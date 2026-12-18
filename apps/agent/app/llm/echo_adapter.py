from __future__ import annotations

import asyncio
from typing import AsyncIterator

from .base import ChatMessage, LLMResponse, StreamEvent, ToolSpec


class EchoAdapter:
    """DEV / TEST adapter. Not for production.

    Streams a deterministic canned response that references the user's last
    message and names the employee's role, so the whole agent loop
    (conversation persist, retrieval retrieval, usage recording, trace rows)
    can exercise end-to-end without a real LLM key.

    Selected by setting DEFAULT_CHAT_MODEL=echo/mock (or any `echo/*` id).
    """

    name = "echo"

    def __init__(self, **_: object) -> None:
        pass

    def _reply(self, system: str, messages: list[ChatMessage]) -> str:
        last_user = next(
            (m.content for m in reversed(messages) if m.role == "user" and m.content),
            "",
        )
        # Grab the employee role from the first line of the system prompt we build.
        first_line = system.strip().split("\n", 1)[0] if system else ""
        return (
            f"(echo adapter — no LLM key configured)\n\n"
            f"{first_line}\n\n"
            f"You said: \"{last_user[:300]}\"\n\n"
            f"In production this would be a real reply from the model specified in the employee's "
            f"configuration. The rest of the agent pipeline — knowledge retrieval, tool calls, "
            f"conversation persistence, usage metering — ran for real."
        )

    async def chat(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3, max_tokens: int = 2048,
    ) -> LLMResponse:
        text = self._reply(system, messages)
        return LLMResponse(
            text=text, tool_calls=[],
            input_tokens=len(system) // 4 + sum(len(m.content) for m in messages) // 4,
            output_tokens=len(text) // 4,
            finish_reason="stop", raw=None,
        )

    async def stream(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3, max_tokens: int = 2048,
    ) -> AsyncIterator[StreamEvent]:
        text = self._reply(system, messages)
        # Emit roughly one word at a time with a small delay to show streaming.
        for word in text.split(" "):
            yield StreamEvent(kind="text", text=word + " ")
            await asyncio.sleep(0.015)
        yield StreamEvent(kind="done", usage={
            "input_tokens": len(system) // 4 + sum(len(m.content) for m in messages) // 4,
            "output_tokens": len(text) // 4,
        })

    async def embed(self, *, model: str, inputs: list[str]) -> list[list[float]]:
        # Deterministic hash-based pseudo-embeddings. Fine for ingest to run end-to-end
        # without a real embedding provider; relevance will be meaningless.
        import hashlib
        out: list[list[float]] = []
        for text in inputs:
            digest = hashlib.sha256(text.encode()).digest()
            # Spread 32 bytes over 1536 dims by tiling and normalizing to [-1, 1].
            vec = [((digest[i % 32]) - 128) / 128.0 for i in range(1536)]
            out.append(vec)
        return out
