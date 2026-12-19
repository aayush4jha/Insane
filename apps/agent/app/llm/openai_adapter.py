from __future__ import annotations

import json
from typing import Any, AsyncIterator

import httpx

from .base import ChatMessage, LLMResponse, StreamEvent, ToolCall, ToolSpec


class OpenAIAdapter:
    name = "openai"
    default_api_base = "https://api.openai.com/v1"

    def __init__(self, *, api_key: str, base_url: str | None = None, timeout: float = 60.0) -> None:
        self._client = httpx.AsyncClient(
            base_url=(base_url or self.default_api_base).rstrip("/"),
            headers={"authorization": f"Bearer {api_key}", "content-type": "application/json"},
            timeout=timeout,
        )

    @staticmethod
    def _to_messages(system: str, messages: list[ChatMessage]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = [{"role": "system", "content": system}]
        for m in messages:
            if m.role == "assistant" and m.tool_calls:
                out.append({
                    "role": "assistant",
                    "content": m.content or None,
                    "tool_calls": [{
                        "id": tc.id, "type": "function",
                        "function": {"name": tc.name, "arguments": json.dumps(tc.arguments)},
                    } for tc in m.tool_calls],
                })
            elif m.role == "tool":
                out.append({"role": "tool", "tool_call_id": m.tool_call_id, "content": m.content})
            else:
                out.append({"role": m.role, "content": m.content})
        return out

    @staticmethod
    def _to_tools(tools: list[ToolSpec] | None) -> list[dict[str, Any]] | None:
        if not tools:
            return None
        return [{
            "type": "function",
            "function": {"name": t.name, "description": t.description, "parameters": t.parameters},
        } for t in tools]

    async def chat(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None, temperature: float = 0.3, max_tokens: int = 2048,
    ) -> LLMResponse:
        payload: dict[str, Any] = {
            "model": model,
            "messages": self._to_messages(system, messages),
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        tools_j = self._to_tools(tools)
        if tools_j:
            payload["tools"] = tools_j

        r = await self._client.post("/chat/completions", json=payload)
        r.raise_for_status()
        data = r.json()
        choice = data["choices"][0]
        msg = choice["message"]
        tool_calls: list[ToolCall] = []
        for tc in msg.get("tool_calls", []) or []:
            try:
                args = json.loads(tc["function"]["arguments"] or "{}")
            except json.JSONDecodeError:
                args = {}
            tool_calls.append(ToolCall(id=tc["id"], name=tc["function"]["name"], arguments=args))
        usage = data.get("usage", {})
        return LLMResponse(
            text=msg.get("content") or "",
            tool_calls=tool_calls,
            input_tokens=usage.get("prompt_tokens", 0),
            output_tokens=usage.get("completion_tokens", 0),
            finish_reason=choice.get("finish_reason", "stop"),
            raw=data,
        )

    async def stream(
        self, *, model: str, system: str, messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None, temperature: float = 0.3, max_tokens: int = 2048,
    ) -> AsyncIterator[StreamEvent]:
        payload: dict[str, Any] = {
            "model": model,
            "messages": self._to_messages(system, messages),
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        tools_j = self._to_tools(tools)
        if tools_j:
            payload["tools"] = tools_j

        partial_tools: dict[int, dict[str, Any]] = {}
        usage: dict[str, int] = {}

        async with self._client.stream("POST", "/chat/completions", json=payload) as r:
            if r.status_code >= 400:
                body = await r.aread()
                yield StreamEvent(kind="error", error=f"openai {r.status_code}: {body.decode()}")
                return
            async for line in r.aiter_lines():
                if not line or not line.startswith("data: "):
                    continue
                data_str = line[6:]
                if data_str == "[DONE]":
                    break
                try:
                    evt = json.loads(data_str)
                except json.JSONDecodeError:
                    continue

                if (u := evt.get("usage")):
                    usage = {"input_tokens": u.get("prompt_tokens", 0), "output_tokens": u.get("completion_tokens", 0)}
                    continue
                choices = evt.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta", {})
                if (text := delta.get("content")):
                    yield StreamEvent(kind="text", text=text)
                for tc in delta.get("tool_calls", []) or []:
                    idx = tc["index"]
                    bucket = partial_tools.setdefault(idx, {"id": tc.get("id"), "name": "", "args": ""})
                    fn = tc.get("function", {})
                    if (nm := fn.get("name")):
                        bucket["name"] = nm
                    if (ag := fn.get("arguments")):
                        bucket["args"] += ag
                    if tc.get("id"):
                        bucket["id"] = tc["id"]

        for b in partial_tools.values():
            try:
                args = json.loads(b["args"] or "{}")
            except json.JSONDecodeError:
                args = {}
            yield StreamEvent(
                kind="tool_call_delta",
                tool_call=ToolCall(id=b["id"] or "", name=b["name"], arguments=args),
            )
        yield StreamEvent(kind="done", usage=usage or None)

    async def embed(self, *, model: str, inputs: list[str]) -> list[list[float]]:
        r = await self._client.post("/embeddings", json={"model": model, "input": inputs})
        r.raise_for_status()
        data = r.json()
        return [item["embedding"] for item in data["data"]]
