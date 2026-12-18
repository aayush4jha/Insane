from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, AsyncIterator, Literal, Protocol


@dataclass
class ChatMessage:
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    tool_call_id: str | None = None          # for role="tool"
    tool_calls: list["ToolCall"] = field(default_factory=list)  # for role="assistant"


@dataclass
class ToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]   # JSON schema


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    """Final (non-streaming) response snapshot."""
    text: str
    tool_calls: list[ToolCall]
    input_tokens: int
    output_tokens: int
    finish_reason: str
    raw: Any = None


@dataclass
class StreamEvent:
    """One event from a streaming LLM call."""
    kind: Literal["text", "tool_call_start", "tool_call_delta", "done", "error"]
    text: str | None = None
    tool_call: ToolCall | None = None
    tool_call_delta: dict[str, Any] | None = None
    usage: dict[str, int] | None = None
    error: str | None = None


class LLMAdapter(Protocol):
    name: str  # "openai" | "anthropic" | "google"

    async def chat(
        self,
        *,
        model: str,
        system: str,
        messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3,
        max_tokens: int = 2048,
    ) -> LLMResponse: ...

    async def stream(
        self,
        *,
        model: str,
        system: str,
        messages: list[ChatMessage],
        tools: list[ToolSpec] | None = None,
        temperature: float = 0.3,
        max_tokens: int = 2048,
    ) -> AsyncIterator[StreamEvent]: ...

    async def embed(self, *, model: str, inputs: list[str]) -> list[list[float]]: ...


def parse_model_id(model_id: str) -> tuple[str, str]:
    """`"anthropic/claude-sonnet-5-5"` -> ("anthropic", "claude-sonnet-5-5")."""
    if "/" not in model_id:
        raise ValueError(f"model id must be 'provider/model', got {model_id!r}")
    provider, name = model_id.split("/", 1)
    return provider, name
