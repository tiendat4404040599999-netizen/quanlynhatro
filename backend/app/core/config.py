import json
from typing import Any

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_DEFAULT_SECRET = "smartrent-dev-secret-key-change-in-production-min-32-chars"


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "SmartRent API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    API_V1_STR: str = "/api/v1"

    DATABASE_URL: str = "sqlite:///./smartrent.db"

    SECRET_KEY: str = _DEV_DEFAULT_SECRET
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]
    UPLOAD_DIR: str = "uploads"

    FRONTEND_URL: str = "http://localhost:5173"
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    SMTP_FROM_EMAIL: str = "no-reply@smartrent.vn"

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        env_lower = self.ENVIRONMENT.strip().lower()
        if env_lower not in {"development", "dev", "test", "testing"}:
            if not self.SECRET_KEY or self.SECRET_KEY == _DEV_DEFAULT_SECRET or len(self.SECRET_KEY) < 32:
                raise ValueError(
                    "SECRET_KEY phải được cấu hình riêng qua biến môi trường (>= 32 ký tự) khi chạy ngoài môi trường development/test"
                )
        return self

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        if isinstance(value, str):
            trimmed = value.strip()
            if trimmed.startswith("["):
                parsed = json.loads(trimmed)
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in trimmed.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        return []

    @property
    def database_dialect(self) -> str:
        """Return normalized database dialect identifier from DATABASE_URL."""
        url_lower = self.DATABASE_URL.lower()
        if url_lower.startswith("sqlite"):
            return "sqlite"
        if url_lower.startswith("postgresql") or url_lower.startswith("postgres"):
            return "postgresql"
        return url_lower.split("://", maxsplit=1)[0]


settings = Settings()
