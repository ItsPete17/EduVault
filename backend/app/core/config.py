from functools import lru_cache
from pathlib import Path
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
    access_token_expire_minutes: int = Field(default=60, ge=1, le=43200)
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
