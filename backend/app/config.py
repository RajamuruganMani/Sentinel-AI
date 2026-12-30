import secrets
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["local", "test", "production"] = "local"
    app_timezone: str = "UTC"
    zero_cost_mode: bool = True
    llm_provider: Literal["mock", "groq", "ollama"] = "mock"

    groq_api_key: SecretStr | None = None
    groq_free_tier_confirmed: bool = False
    groq_remote_synthetic_opt_in: bool = False

    ollama_base_url: str = "http://localhost:11434"
    allow_local_fallback: bool = False

    llm_max_calls_per_run: int = Field(default=4, ge=1, le=4)
    llm_max_input_tokens: int = Field(default=4000, ge=1, le=4000)
    llm_max_output_tokens: int = Field(default=800, ge=1, le=800)
    llm_concurrency: int = Field(default=1, ge=1, le=1)
    llm_runs_per_day: int = Field(default=10, ge=1, le=10)

    database_url: str = (
        "postgresql+psycopg://sentinel_app:change-me-local-only@127.0.0.1:5432/sentinel"
    )
    database_pool_size: int = Field(default=5, ge=1, le=20)
    database_max_overflow: int = Field(default=5, ge=0, le=20)
    database_pool_timeout_seconds: int = Field(default=30, ge=1, le=120)
    database_connect_timeout_seconds: int = Field(default=5, ge=1, le=30)

    jwt_secret: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    jwt_issuer: str = "sentinel-local"
    jwt_audience: str = "sentinel-ui"
    access_token_minutes: int = Field(default=15, ge=1, le=60)
    refresh_token_days: int = Field(default=7, ge=1, le=30)
    cookie_secure: bool = False
    same_origin: str = "http://localhost:3000"
    login_max_attempts: int = Field(default=5, ge=1, le=20)
    login_window_minutes: int = Field(default=15, ge=1, le=60)
    max_upload_bytes: int = Field(default=5_242_880, ge=1, le=5_242_880)
    max_log_lines: int = Field(default=10_000, ge=1, le=10_000)
    max_log_line_bytes: int = Field(default=16_384, ge=1, le=16_384)

    @model_validator(mode="after")
    def validate_provider_and_zero_cost(self) -> "Settings":
        if len(self.jwt_secret.encode("utf-8")) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 bytes")
        if (
            not self.same_origin.startswith(("http://localhost", "http://127.0.0.1"))
            and self.app_env == "local"
        ):
            raise ValueError("SAME_ORIGIN must use a local loopback URL")
        if not self.zero_cost_mode:
            raise ValueError("ZERO_COST_MODE must remain true")
        if self.allow_local_fallback:
            raise ValueError("ALLOW_LOCAL_FALLBACK must remain false")

        if self.llm_provider == "groq":
            if not self.groq_api_key:
                raise ValueError("Groq API key is required when Groq is selected")
            if not self.groq_free_tier_confirmed:
                raise ValueError("Groq Free-tier confirmation is required")
            if not self.groq_remote_synthetic_opt_in:
                raise ValueError("Groq synthetic-only opt-in is required")

        if self.llm_provider == "ollama":
            base_url = self.ollama_base_url.lower()
            if not base_url.startswith(("http://localhost", "http://127.0.0.1", "http://[::1]")):
                raise ValueError("OLLAMA_BASE_URL must use loopback")

        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
