from __future__ import annotations

import httpx

from .config import settings
from .db import tenant_conn


class TranscriptionDisabled(RuntimeError):
    pass


async def transcribe_audio(
    *,
    organization_id: str,
    employee_id: str | None,
    user_id: str | None,
    filename: str,
    content_type: str,
    data: bytes,
    language: str = "en",
) -> str:
    """Server-side speech-to-text. Currently backed by OpenAI's Whisper
    endpoint; swappable per the LLM adapter pattern if we add another STT
    provider later.

    Raises `TranscriptionDisabled` when no provider key is configured so the
    web layer can surface a clear, actionable message to the user.
    """
    if not settings.openai_api_key:
        raise TranscriptionDisabled("OPENAI_API_KEY not configured on the agent service")

    files = {"file": (filename, data, content_type or "audio/webm")}
    form = {
        "model": "whisper-1",
        "language": language,
        "response_format": "json",
    }
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            "https://api.openai.com/v1/audio/transcriptions",
            headers={"authorization": f"Bearer {settings.openai_api_key}"},
            data=form,
            files=files,
        )
    if r.status_code >= 400:
        raise RuntimeError(f"whisper {r.status_code}: {r.text[:400]}")
    text = r.json().get("text", "")

    # Record usage so it shows up in the per-org bill.
    if organization_id:
        try:
            async with tenant_conn(organization_id, user_id) as conn:
                await conn.execute(
                    """
                    insert into usage_records
                      (organization_id, employee_id, kind, provider, model, quantity, cost_usd, cost_inr)
                    values ($1, $2, 'stt_seconds', 'openai', 'whisper-1', $3, 0, 0)
                    """,
                    organization_id, employee_id, max(1, len(data) // 16000),
                )
        except Exception:
            pass

    return text
