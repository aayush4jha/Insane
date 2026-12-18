from __future__ import annotations

import json
from typing import Any, AsyncIterator

import httpx

from .base import ChatMessage, LLMResponse, StreamEvent, ToolCall, ToolSpec


class AnthropicAdapter:
    """Anthropic Messages API adapter (REST, no SDK dependency)."""

    name = "anthropic"
    api_base = "https://api.anthropic.com/v1"

    def __init__(self, *, api_key: str, timeout: float = 60.0) -> None:
        self._client = httpx.AsyncClient(
            base_url=self.api_base,
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            timeout=timeout,
        )

    # ---------- helpers ----------

    @staticmethod
    def _to_messages(messages: list[ChatMessage]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for m in messages:
            if m.role == "system":
                # system is a top-level param in Anthropic; skip here
                continue
            if m.role == "assistant" and m.tool_calls:
                blocks: list[dict[str, Any]] = []
                if m.content:
                    blocks.append({"type": "text", "text": m.content})
                for tc in m.tool_calls:
                    blocks.append({
                        "type": "tool_use",
                        "id": tc.id,
                        "name": tc.name,
                        "input": tc.arguments,
                    })
                out.append({"role": "assistant", "content": blocks})
                continue
            if m.role == "tool":
                out.append({
                    "role": "user",
                    "content": [{
                        "type": "tool_result",
                        "tool_use_id": m.tool_call_id,
                        "content": m.content,
                    }],
                })
                continue
            out.append({"role": m.role, "content": m.content})
        return out

    @staticmethod
    def _to_tools(tools: list[ToolSpec] | None) -> list[dict[str, Any]] | None:
        if not tools:
            return None
        return [{"name": t.name, "description": t.description, "input_schema": t.parameters} for t in tools]

    # ---------- api ----------

    async def chat(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3, max_tokens: int = 2048,
    ) -> LLMResponse:
        payload: dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "system": system,
            "messages": self._to_messages(messages),
        }
        anth_tools = self._to_tools(tools)
        if anth_tools:
            payload["tools"] = anth_tools

        r = await self._client.post("/messages", json=payload)
        r.raise_for_status()
        data = r.json()

        text_parts: list[str] = []
        tool_calls: list[ToolCall] = []
        for block in data.get("content", []):
            if block["type"] == "text":
                text_parts.append(block["text"])
            elif block["type"] == "tool_use":
                tool_calls.append(ToolCall(id=block["id"], name=block["name"], arguments=block.get("input", {})))
        usage = data.get("usage", {})
        return LLMResponse(
            text="".join(text_parts),
            tool_calls=tool_calls,
            input_tokens=usage.get("input_tokens", 0),
            output_tokens=usage.get("output_tokens", 0),
            finish_reason=data.get("stop_reason", "stop"),
            raw=data,
        )

    async def stream(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3, max_tokens: int = 2048,
    ) -> AsyncIterator[StreamEvent]:
        payload: dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "system": system,
            "messages": self._to_messages(messages),
            "stream": True,
        }
        anth_tools = self._to_tools(tools)
        if anth_tools:
            payload["tools"] = anth_tools

        async with self._client.stream("POST", "/messages", json=payload) as r:
            if r.status_code >= 400:
                body = await r.aread()
                yield StreamEvent(kind="error", error=f"anthropic {r.status_code}: {body.decode()}")
                return

            partial_tools: dict[int, dict[str, Any]] = {}
            usage: dict[str, int] = {}
            async for line in r.aiter_lines():
                if not line or not line.startswith("data: "):
                    continue
                try:
                    evt = json.loads(line[6:])
                except json.JSONDecodeError:
                    continue

                etype = evt.get("type")
                if etype == "content_block_start":
                    block = evt.get("content_block", {})
                    if block.get("type") == "tool_use":
                        idx = evt["index"]
                        partial_tools[idx] = {
                            "id": block["id"],
                            "name": block["name"],
                            "arguments_buf": "",
                        }
                        yield StreamEvent(
                            kind="tool_call_start",
                            tool_call=ToolCall(id=block["id"], name=block["name"], arguments={}),
                        )
                elif etype == "content_block_delta":
                    delta = evt.get("delta", {})
                    if delta.get("type") == "text_delta":
                        yield StreamEvent(kind="text", text=delta.get("text", ""))
                    elif delta.get("type") == "input_json_delta":
                        idx = evt["index"]
                        if idx in partial_tools:
                            partial_tools[idx]["arguments_buf"] += delta.get("partial_json", "")
                elif etype == "message_delta":
                    u = evt.get("usage", {})
                    if u:
                        usage.update(u)
                elif etype == "message_stop":
                    pass

            # Flush any complete tool calls
            for pt in partial_tools.values():
                try:
                    args = json.loads(pt["arguments_buf"] or "{}")
                except json.JSONDecodeError:
                    args = {}
                yield StreamEvent(
                    kind="tool_call_delta",
                    tool_call=ToolCall(id=pt["id"], name=pt["name"], arguments=args),
                )
            yield StreamEvent(kind="done", usage=usage or None)

    async def embed(self, *, model: str, inputs: list[str]) -> list[list[float]]:
        raise NotImplementedError("Anthropic adapter does not provide embeddings; use OpenAI adapter for embeddings.")
