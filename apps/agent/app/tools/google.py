"""
Google (Gmail + Calendar) tool handlers.

Agent reads the org's `integrations` + `integration_credentials` rows via service
role (bypassrls), decrypts tokens with APP_ENCRYPTION_KEY, refreshes them when
near expiry, and talks to Gmail / Calendar REST directly.
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from ..config import settings
from ..db import pool
from .registry import ToolExecutionContext

# --- crypto (mirrors apps/web/lib/crypto.ts) ---

_NONCE = 12
_TAG = 16


def _load_key() -> bytes:
    raw = os.environ.get("APP_ENCRYPTION_KEY")
    if not raw:
        raise RuntimeError("APP_ENCRYPTION_KEY missing in agent service")
    if len(raw) == 64 and all(c in "0123456789abcdefABCDEF" for c in raw):
        return bytes.fromhex(raw)
    return hashlib.sha256(raw.encode()).digest()


def _decrypt(blob: bytes | memoryview | None) -> str | None:
    if blob is None:
        return None
    buf = bytes(blob)
    if len(buf) < _NONCE + _TAG:
        return None
    nonce, tag, ct = buf[:_NONCE], buf[_NONCE:_NONCE + _TAG], buf[_NONCE + _TAG:]
    aesgcm = AESGCM(_load_key())
    return aesgcm.decrypt(nonce, ct + tag, None).decode("utf-8")


def _encrypt(plaintext: str) -> bytes:
    import os as _os
    nonce = _os.urandom(_NONCE)
    aesgcm = AESGCM(_load_key())
    ct_and_tag = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), None)
    return nonce + ct_and_tag[-_TAG:] + ct_and_tag[:-_TAG]


# --- integration access ---

@dataclass
class GoogleCredentials:
    integration_id: str
    access_token: str
    refresh_token: str | None
    expires_at: datetime | None


async def _load_credentials(organization_id: str) -> GoogleCredentials | None:
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            select i.id, c.encrypted_access_token, c.encrypted_refresh_token, c.expires_at
              from integrations i
              join integration_credentials c on c.integration_id = i.id
             where i.organization_id = $1 and i.provider = 'google' and i.status = 'connected'
             order by i.created_at desc
             limit 1
            """,
            organization_id,
        )
    if not row:
        return None
    access = _decrypt(row["encrypted_access_token"])
    refresh = _decrypt(row["encrypted_refresh_token"])
    if not access:
        return None
    return GoogleCredentials(
        integration_id=str(row["id"]),
        access_token=access,
        refresh_token=refresh or None,
        expires_at=row["expires_at"],
    )


async def _refresh_if_near_expiry(creds: GoogleCredentials) -> GoogleCredentials:
    if not creds.expires_at or not creds.refresh_token:
        return creds
    if creds.expires_at - datetime.now(timezone.utc) > timedelta(seconds=60):
        return creds
    client_id = os.environ["GOOGLE_CLIENT_ID"]
    client_secret = os.environ["GOOGLE_CLIENT_SECRET"]
    async with httpx.AsyncClient(timeout=20) as http:
        r = await http.post(
            "https://oauth2.googleapis.com/token",
            data={
                "refresh_token": creds.refresh_token,
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "refresh_token",
            },
        )
        r.raise_for_status()
        j = r.json()
    new_access = j["access_token"]
    new_expires = datetime.now(timezone.utc) + timedelta(seconds=max(0, int(j.get("expires_in", 0)) - 30))
    async with pool.acquire() as conn:
        await conn.execute(
            """
            update integration_credentials
               set encrypted_access_token = $1, expires_at = $2, updated_at = now()
             where integration_id = $3
            """,
            _encrypt(new_access), new_expires, creds.integration_id,
        )
    return GoogleCredentials(
        integration_id=creds.integration_id,
        access_token=new_access,
        refresh_token=creds.refresh_token,
        expires_at=new_expires,
    )


async def _authed_client(organization_id: str) -> tuple[GoogleCredentials, httpx.AsyncClient] | None:
    creds = await _load_credentials(organization_id)
    if not creds:
        return None
    creds = await _refresh_if_near_expiry(creds)
    http = httpx.AsyncClient(
        timeout=30,
        headers={"authorization": f"Bearer {creds.access_token}", "accept": "application/json"},
    )
    return creds, http


# --- tool handlers ---

async def send_email(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    to = (args.get("to") or "").strip()
    subject = (args.get("subject") or "").strip()
    body = (args.get("body") or "").strip()
    cc = args.get("cc")
    bcc = args.get("bcc")
    if not to or not subject or not body:
        return {"ok": False, "error": "to, subject and body are required"}

    bundle = await _authed_client(ctx.organization_id)
    if not bundle:
        return {"ok": False, "error": "google_not_connected"}
    creds, http = bundle
    try:
        msg = EmailMessage()
        msg["To"] = to
        msg["Subject"] = subject
        if cc: msg["Cc"] = cc
        if bcc: msg["Bcc"] = bcc
        msg.set_content(body)
        raw = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii").rstrip("=")

        r = await http.post(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            json={"raw": raw},
        )
        if r.status_code >= 400:
            return {"ok": False, "error": f"gmail {r.status_code}: {r.text[:400]}"}
        data = r.json()
        return {"ok": True, "message_id": data.get("id"), "thread_id": data.get("threadId")}
    finally:
        await http.aclose()


async def create_calendar_event(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    summary = (args.get("summary") or "").strip()
    start = (args.get("start") or "").strip()
    end = (args.get("end") or "").strip()
    attendees = args.get("attendees") or []
    description = args.get("description") or ""
    calendar_id = args.get("calendar_id") or "primary"
    if not summary or not start or not end:
        return {"ok": False, "error": "summary, start and end (RFC3339) are required"}

    bundle = await _authed_client(ctx.organization_id)
    if not bundle:
        return {"ok": False, "error": "google_not_connected"}
    _, http = bundle
    try:
        body = {
            "summary": summary,
            "description": description,
            "start": {"dateTime": start},
            "end": {"dateTime": end},
        }
        if attendees:
            body["attendees"] = [{"email": a} for a in attendees if isinstance(a, str) and a]
        r = await http.post(
            f"https://www.googleapis.com/calendar/v3/calendars/{calendar_id}/events",
            params={"sendUpdates": "all"},
            json=body,
        )
        if r.status_code >= 400:
            return {"ok": False, "error": f"calendar {r.status_code}: {r.text[:400]}"}
        data = r.json()
        return {
            "ok": True,
            "event_id": data.get("id"),
            "html_link": data.get("htmlLink"),
            "status": data.get("status"),
        }
    finally:
        await http.aclose()


async def find_free_time(ctx: ToolExecutionContext, args: dict[str, Any]) -> dict[str, Any]:
    time_min = (args.get("time_min") or "").strip()
    time_max = (args.get("time_max") or "").strip()
    calendar_id = args.get("calendar_id") or "primary"
    if not time_min or not time_max:
        return {"ok": False, "error": "time_min and time_max (RFC3339) are required"}

    bundle = await _authed_client(ctx.organization_id)
    if not bundle:
        return {"ok": False, "error": "google_not_connected"}
    _, http = bundle
    try:
        r = await http.post(
            "https://www.googleapis.com/calendar/v3/freeBusy",
            json={"timeMin": time_min, "timeMax": time_max, "items": [{"id": calendar_id}]},
        )
        if r.status_code >= 400:
            return {"ok": False, "error": f"calendar {r.status_code}: {r.text[:400]}"}
        data = r.json()
        busy = data.get("calendars", {}).get(calendar_id, {}).get("busy", [])
        return {"ok": True, "busy": busy}
    finally:
        await http.aclose()
