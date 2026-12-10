from functools import lru_cache
import secrets

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "LifeOS API"
    api_prefix: str = "/api"
    database_url: str = "sqlite:///./app.db"
    # Each development instance gets an unpredictable secret unless one is configured.
    # Production must set LIFEOS_SECRET_KEY explicitly so it remains stable across restarts.
    secret_key: str = Field(default_factory=lambda: secrets.token_urlsafe(48), min_length=32)
    environment: str = "development"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60 * 24
    upload_dir: str = "uploads"
    max_upload_mb: int = 10
    ai_provider: str = "rules"
    ai_base_url: str = "https://api.openai.com/v1"
    ai_api_key: str = ""
    ai_model: str = "gpt-4o-mini"
    # Optional fallback provider (e.g. Groq) — tried when primary fails or returns empty
    ai_fallback_base_url: str = ""
    ai_fallback_key: str = ""
    ai_fallback_model: str = ""
    # Second fallback (e.g. OpenRouter)
    ai_fallback2_base_url: str = ""
    ai_fallback2_key: str = ""
    ai_fallback2_model: str = ""
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    model_config = SettingsConfigDict(env_prefix="LIFEOS_", env_file=".env", extra="ignore")

    @model_validator(mode="after")
    def require_production_secret(self):
        if self.environment.lower() in {"production", "prod"} and not __import__("os").environ.get("LIFEOS_SECRET_KEY"):
            raise ValueError("LIFEOS_SECRET_KEY must be configured in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
