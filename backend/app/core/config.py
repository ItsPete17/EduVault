from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "EduVault API"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+psycopg://eduvault:eduvault@localhost:5432/eduvault"
    test_database_url: str | None = None
    secret_key: str = "development-only-change-me"
    access_token_expire_minutes: int = Field(default=15, ge=1, le=60)
    session_hours: int = Field(default=8, ge=1, le=24)
    remembered_session_days: int = Field(default=30, ge=1, le=90)
    verification_token_minutes: int = Field(default=1440, ge=5, le=2880)
    reset_token_minutes: int = Field(default=30, ge=5, le=120)
    account_rate_limit_requests: int = Field(default=10, ge=1, le=100)
    account_rate_limit_window_seconds: int = Field(default=300, ge=1, le=3600)
    email_backend: Literal["development", "disabled"] | None = None
    email_outbox_path: Path = Path("private-mail")
    frontend_url: str = "http://127.0.0.1:5173"
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://127.0.0.1:8000/api/v1/auth/google/callback"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )
    storage_path: Path = Path("storage")
    max_upload_size_mb: int = Field(default=100, ge=1, le=1024)
    rate_limit_enabled: bool = True
    auth_rate_limit_requests: int = Field(default=10, ge=1, le=1000)
    auth_rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600)
    upload_rate_limit_requests: int = Field(default=30, ge=1, le=1000)
    upload_rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600)
    log_level: str = "INFO"
    app_timezone: str = "Asia/Ho_Chi_Minh"
    join_rate_limit_requests: int = Field(default=10, ge=1, le=1000)
    question_rate_limit_requests: int = Field(default=20, ge=1, le=1000)
    course_rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600)
    media_cookie_seconds: int = Field(default=300, ge=60, le=600)
    knowledge_max_file_mb: int = Field(default=10, ge=1, le=25)
    knowledge_max_pages: int = Field(default=150, ge=1, le=500)
    knowledge_max_chars: int = Field(default=200000, ge=1000, le=500000)
    knowledge_max_chunks: int = Field(default=200, ge=1, le=500)
    knowledge_chunk_chars: int = Field(default=1600, ge=400, le=3000)
    knowledge_timeout_seconds: int = Field(default=15, ge=1, le=30)
    knowledge_worker_memory_mb: int = Field(default=256, ge=128, le=512)
    ai_provider: Literal["disabled", "openai"] = "disabled"
    ai_model: str = ""
    ai_api_key: str = Field(default="", repr=False)
    ai_request_timeout_seconds: int = Field(default=25, ge=1, le=60)
    ai_max_output_tokens: int = Field(default=1000, ge=100, le=4000)
    ai_max_context_chars: int = Field(default=12000, ge=1000, le=30000)
    ai_top_k_resource_chunks: int = Field(default=6, ge=1, le=12)
    ai_rate_limit_requests: int = Field(default=10, ge=1, le=100)
    ai_rate_limit_window_seconds: int = Field(default=300, ge=1, le=3600)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_runtime_configuration(self) -> "Settings":
        environment = self.app_env.strip().casefold()
        if environment not in {"development", "test", "staging", "production"}:
            raise ValueError("APP_ENV must be development, test, staging, or production")
        self.app_env = environment
        if self.email_backend is None:
            self.email_backend = "development" if environment in {"development", "test"} else "disabled"
        if environment in {"staging", "production"} and self.email_backend == "development":
            raise ValueError("Development email delivery is forbidden outside development/test")
        if str(self.email_outbox_path).strip() in {"", "."}:
            raise ValueError("EMAIL_OUTBOX_PATH must identify a dedicated private directory")
        frontend = urlsplit(self.frontend_url)
        if frontend.scheme not in {"http", "https"} or not frontend.netloc or frontend.path not in {"", "/"} or frontend.query or frontend.fragment or frontend.username:
            raise ValueError("FRONTEND_URL must be an explicit web origin")
        self.frontend_url = self.frontend_url.rstrip("/")
        if bool(self.google_client_id) != bool(self.google_client_secret):
            raise ValueError("Configure both Google client settings or neither")
        if self.google_client_id:
            callback = urlsplit(self.google_redirect_uri)
            if callback.scheme not in {"http", "https"} or not callback.netloc or callback.query or callback.fragment or callback.username:
                raise ValueError("GOOGLE_REDIRECT_URI must be an explicit callback URL")
            if callback.path != self.api_v1_prefix + "/auth/google/callback":
                raise ValueError("GOOGLE_REDIRECT_URI must target the Google callback route")
            if environment in {"staging", "production"} and (callback.scheme != "https" or frontend.scheme != "https"):
                raise ValueError("Google authentication requires HTTPS in staging/production")
        if environment in {"staging", "production"} and "app_timezone" not in self.model_fields_set:
            raise ValueError("Set APP_TIMEZONE explicitly for staging and production")
        try:
            ZoneInfo(self.app_timezone)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("APP_TIMEZONE must be a recognized IANA timezone") from None

        if not self.database_url.strip().casefold().startswith("postgresql"):
            raise ValueError("DATABASE_URL must be a PostgreSQL SQLAlchemy URL")
        if str(self.storage_path).strip() in {"", "."}:
            raise ValueError("STORAGE_PATH must identify a dedicated private-storage directory")

        placeholder_secrets = {
            "development-only-change-me",
            "replace-with-a-long-random-value",
            "change-me",
        }
        if environment in {"staging", "production"} and (
            len(self.secret_key) < 32 or self.secret_key.casefold() in placeholder_secrets
        ):
            raise ValueError(
                "SECRET_KEY must be a non-placeholder value of at least 32 characters "
                "in staging and production"
            )

        normalized_origins: list[str] = []
        for origin in self.cors_origins:
            cleaned = origin.strip().rstrip("/")
            parsed = urlsplit(cleaned)
            if cleaned == "*" or parsed.scheme not in {"http", "https"} or not parsed.netloc:
                raise ValueError("CORS_ORIGINS must contain explicit HTTP(S) origins")
            if parsed.path or parsed.query or parsed.fragment:
                raise ValueError("CORS_ORIGINS entries must not contain paths, queries, or fragments")
            if cleaned not in normalized_origins:
                normalized_origins.append(cleaned)
        if not normalized_origins:
            raise ValueError("CORS_ORIGINS must contain at least one explicit origin")
        self.cors_origins = normalized_origins

        normalized_log_level = self.log_level.strip().upper()
        if normalized_log_level not in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
            raise ValueError("LOG_LEVEL must be DEBUG, INFO, WARNING, ERROR, or CRITICAL")
        self.log_level = normalized_log_level
        return self

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
