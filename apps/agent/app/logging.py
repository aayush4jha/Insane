"""Structured JSON logger with request-id propagation.

Writes one JSON line per event. Correlation ids (request_id, organization_id)
live in a contextvar so the orchestrator and tool handlers see the same
request without threading them through every call.
"""
from __future__ import annotations

import contextvars
import json
import os
import sys
import time
import traceback
import uuid
from typing import Any

_ctx: contextvars.ContextVar[dict[str, Any] | None] = contextvars.ContextVar("log_ctx", default=None)


def new_request_id() -> str:
    return uuid.uuid4().hex[:16]


def set_context(**fields: Any) -> contextvars.Token:
    cur = dict(_ctx.get() or {})
    cur.update({k: v for k, v in fields.items() if v is not None})
    return _ctx.set(cur)


def reset_context(token: contextvars.Token) -> None:
    _ctx.reset(token)


def _emit(level: str, msg: str, fields: dict[str, Any] | None = None) -> None:
    rec: dict[str, Any] = {
        "t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "lvl": level,
        "msg": msg,
    }
    if (c := _ctx.get()):
        rec.update(c)
    if fields:
        rec.update(fields)
    try:
        line = json.dumps(rec, default=str)
    except Exception:
        line = json.dumps({"lvl": "error", "msg": "log_serialize_failed", "raw": str(rec)[:2000]})
    (sys.stderr if level == "error" else sys.stdout).write(line + "\n")
    if level == "error" and os.environ.get("SENTRY_DSN"):
        _sentry_capture(rec)


def info(msg: str, **fields: Any) -> None: _emit("info", msg, fields)
def warn(msg: str, **fields: Any) -> None: _emit("warn", msg, fields)
def error(msg: str, **fields: Any) -> None: _emit("error", msg, fields)
def debug(msg: str, **fields: Any) -> None: _emit("debug", msg, fields)


def _sentry_capture(entry: dict[str, Any]) -> None:
    import re, urllib.request, urllib.error
    try:
        dsn = os.environ["SENTRY_DSN"]
        m = re.match(r"^(https?)://([^@]+)@([^/]+)/(\d+)$", dsn)
        if not m:
            return
        scheme, pub, host, proj = m.groups()
        url = f"{scheme}://{host}/api/{proj}/envelope/"
        event_id = uuid.uuid4().hex
        event = {
            "event_id": event_id,
            "timestamp": time.time(),
            "platform": "python",
            "level": "error",
            "logger": "workforce-agent",
            "message": {"formatted": str(entry.get("msg"))},
            "extra": entry,
        }
        envelope = (
            json.dumps({"event_id": event_id, "sent_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
            + "\n" + json.dumps({"type": "event"})
            + "\n" + json.dumps(event, default=str)
            + "\n"
        )
        req = urllib.request.Request(
            url,
            data=envelope.encode(),
            headers={
                "content-type": "application/x-sentry-envelope",
                "x-sentry-auth": f"Sentry sentry_version=7, sentry_client=workforce-tiny/0.1, sentry_key={pub}",
            },
            method="POST",
        )
        try:
            urllib.request.urlopen(req, timeout=2).close()
        except Exception:
            pass  # telemetry failures never surface
    except Exception:
        traceback.print_exc()
