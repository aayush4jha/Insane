from __future__ import annotations

from typing import Any, AsyncIterator

import httpx

from .base import ChatMessage, LLMResponse, StreamEvent, ToolSpec


class GoogleAdapter:
    """Stub adapter for Gemini. Implemented against generativelanguage.googleapis.com.

    Non-streaming only for now; the orchestrator falls back to Anthropic/OpenAI
    when streaming + tool-calling is required. Rip and replace when adding
    first-class Gemini support.
    """

    name = "google"
    api_base = "https://generativelanguage.googleapis.com/v1beta"

    def __init__(self, *, api_key: str, timeout: float = 60.0) -> None:
        self._api_key = api_key
        self._client = httpx.AsyncClient(base_url=self.api_base, timeout=timeout)

    async def chat(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None, temperature: float = 0.3, max_tokens: int = 2048,
    ) -> LLMResponse:
        contents: list[dict[str, Any]] = []
        for m in messages:
            if m.role == "system":
                continue
            role = "user" if m.role == "user" else "model"
            contents.append({"role": role, "parts": [{"text": m.content}]})

        payload: dict[str, Any] = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
        }
        r = await self._client.post(
            f"/models/{model}:generateContent",
            params={"key": self._api_key}, json=payload,
        )
        r.raise_for_status()
        data = r.json()
        parts = (((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
        text = "".join(p.get("text", "") for p in parts)
        usage = data.get("usageMetadata", {})
        return LLMResponse(
            text=text, tool_calls=[],
            input_tokens=usage.get("promptTokenCount", 0),
            output_tokens=usage.get("candidatesTokenCount", 0),
            finish_reason="stop", raw=data,
        )

    async def stream(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None, temperature: float = 0.3, max_tokens: int = 2048,
    ) -> AsyncIterator[StreamEvent]:
        resp = await self.chat(
            model=model, system=system, messages=messages,
            tools=tools, temperature=temperature, max_tokens=max_tokens,
        )
        if resp.text:
            yield StreamEvent(kind="text", text=resp.text)
        yield StreamEvent(kind="done", usage={
            "input_tokens": resp.input_tokens, "output_tokens": resp.output_tokens,
        })

    async def embed(self, *, model: str, inputs: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for text in inputs:
            r = await self._client.post(
                f"/models/{model}:embedContent",
                params={"key": self._api_key},
                json={"content": {"parts": [{"text": text}]}},
            )
            r.raise_for_status()
            out.append(r.json()["embedding"]["values"])
        return out
