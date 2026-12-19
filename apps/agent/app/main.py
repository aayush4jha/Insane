from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, Field

from .config import settings
from .db import close_pool, get_pool
from .logging import error as log_error, info as log_info, new_request_id, reset_context, set_context
from .orchestrator import run_chat_stream
from .rag import ingest_document
from .stt import TranscriptionDisabled, transcribe_audio


@asynccontextmanager
async def lifespan(_: FastAPI):
    await get_pool()
    log_info("agent_startup", default_model=settings.default_chat_model)
    yield
    await close_pool()


app = FastAPI(title="Workforce AI agent service", lifespan=lifespan)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    rid = request.headers.get("x-request-id") or new_request_id()
    token = set_context(request_id=rid, route=request.url.path, method=request.method)
    try:
        response = await call_next(request)
    except Exception as e:
        log_error("unhandled_exception", error=str(e), type=type(e).__name__)
        raise
    finally:
        reset_context(token)
    response.headers["x-request-id"] = rid
    return response


def _verify_shared_secret(x_agent_key: str | None) -> None:
    if not settings.agent_service_shared_secret:
        raise HTTPException(status_code=500, detail="AGENT_SERVICE_SHARED_SECRET not configured")
    if not x_agent_key or x_agent_key != settings.agent_service_shared_secret:
        raise HTTPException(status_code=401, detail="invalid x-agent-key")


# ---------- Health ----------

@app.get("/health")
async def health():
    providers = {
        "openai": bool(settings.openai_api_key),
        "anthropic": bool(settings.anthropic_api_key),
        "google": bool(settings.google_api_key),
    }
    return {"ok": True, "providers": providers, "default_model": settings.default_chat_model}


# ---------- Chat ----------

class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str = Field(max_length=10_000)


class ChatRequest(BaseModel):
    organization_id: str
    user_id: str | None = None
    employee_id: str
    channel: Literal["web_chat", "whatsapp", "email", "voice", "api", "internal"] = "internal"
    conversation_id: str | None = None
    messages: list[ChatMessageIn] = Field(min_length=1, max_length=50)


@app.post("/v1/chat")
async def chat(req: ChatRequest, x_agent_key: str | None = Header(default=None)):
    _verify_shared_secret(x_agent_key)

    async def gen():
        async for chunk in run_chat_stream(
            organization_id=req.organization_id,
            user_id=req.user_id,
            employee_id=req.employee_id,
            channel=req.channel,
            conversation_id=req.conversation_id,
            messages=[m.model_dump() for m in req.messages],
        ):
            yield chunk

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")


# ---------- Document ingest ----------

class IngestRequest(BaseModel):
    organization_id: str
    document_id: str
    file_path: str
    mime_type: str | None = None
    user_id: str | None = None


MAX_AUDIO_BYTES = 25 * 1024 * 1024


@app.post("/v1/transcribe")
async def transcribe(
    x_agent_key: str | None = Header(default=None),
    file: UploadFile = File(...),
    language: str = Form("en"),
    organization_id: str = Form(...),
    employee_id: str | None = Form(default=None),
    user_id: str | None = Form(default=None),
):
    _verify_shared_secret(x_agent_key)
    data = await file.read()
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="audio_too_large")
    try:
        text = await transcribe_audio(
            organization_id=organization_id,
            employee_id=employee_id,
            user_id=user_id,
            filename=file.filename or "clip.webm",
            content_type=file.content_type or "audio/webm",
            data=data,
            language=language,
        )
    except TranscriptionDisabled as e:
        return JSONResponse(status_code=503, content={"error": "transcription_disabled", "detail": str(e)})
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=500, content={"error": "transcription_failed", "detail": str(e)})
    return {"ok": True, "text": text}


@app.post("/v1/ingest")
async def ingest(req: IngestRequest, x_agent_key: str | None = Header(default=None)):
    _verify_shared_secret(x_agent_key)
    try:
        chunk_count = await ingest_document(
            organization_id=req.organization_id,
            document_id=req.document_id,
            file_path=req.file_path,
            mime_type=req.mime_type,
            user_id=req.user_id,
        )
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=500, content={"ok": False, "error": str(e)})
    return {"ok": True, "chunks": chunk_count}


# ---------- Error handler ----------

@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"error": "internal", "detail": str(exc)})
