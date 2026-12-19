from __future__ import annotations

from functools import lru_cache

from ..config import settings
from .base import LLMAdapter


class ProviderNotConfigured(RuntimeError):
    pass


@lru_cache(maxsize=4)
def get_adapter(provider: str) -> LLMAdapter:
    if provider == "openai":
        if not settings.openai_api_key:
            raise ProviderNotConfigured("OPENAI_API_KEY not set")
        from .openai_adapter import OpenAIAdapter
        return OpenAIAdapter(api_key=settings.openai_api_key, base_url=settings.openai_base_url)

    if provider == "anthropic":
        if not settings.anthropic_api_key:
            raise ProviderNotConfigured("ANTHROPIC_API_KEY not set")
        from .anthropic_adapter import AnthropicAdapter
        return AnthropicAdapter(api_key=settings.anthropic_api_key)

    if provider == "google":
        if not settings.google_api_key:
            raise ProviderNotConfigured("GOOGLE_API_KEY not set")
        from .google_adapter import GoogleAdapter
        return GoogleAdapter(api_key=settings.google_api_key)

    if provider == "echo":
        # DEV ONLY — no real inference. Selected by DEFAULT_CHAT_MODEL=echo/mock.
        from .echo_adapter import EchoAdapter
        return EchoAdapter()

    raise ProviderNotConfigured(f"unknown provider: {provider}")
