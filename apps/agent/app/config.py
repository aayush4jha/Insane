from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Service
    agent_service_shared_secret: str = ""
    port: int = 8001

    # DB
    database_url: str = "postgresql://postgres:postgres@localhost:5432/workforce"

    # LLM provider keys (at least one required for the engine to work)
    openai_api_key: str | None = None
    # Optional override for the OpenAI-compatible base URL. Point at Groq
    # (https://api.groq.com/openai/v1) or any other OpenAI-compatible host to
    # swap providers without code changes.
    openai_base_url: str | None = None
    anthropic_api_key: str | None = None
    google_api_key: str | None = None

    # Defaults
    default_chat_model: str = "anthropic/claude-sonnet-5-5"
    default_embedding_model: str = "openai/text-embedding-3-small"

    # Agent loop limits
    max_tool_iterations: int = 10
    llm_timeout_seconds: int = 60
    rag_top_k: int = 6


settings = Settings()
