from functools import lru_cache
import os
from urllib.parse import quote_plus

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "WoodStock Inventory"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/inventory"
    onitsha_database_url: str = ""

    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 168  # 7 days

    admin_username: str = "admin"
    admin_password: str = ""

    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@woodstock.local"

    app_timezone: str = "Africa/Lagos"
    cookie_secure: str = "auto"  # "auto", "true", or "false"
    enable_scheduler: bool = True
    cors_allowed_origins: str = ""

    @property
    def allowed_origins(self) -> list[str]:
        """Return configured cross-origin browser clients."""
        return [origin.strip().rstrip("/") for origin in self.cors_allowed_origins.split(",") if origin.strip()]

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Clean and normalize DATABASE_URL to use psycopg3 for PostgreSQL."""
        cleaned = (value or "").strip().strip('"').strip("'").strip()
        if cleaned.startswith("DATABASE_URL="):
            cleaned = cleaned[len("DATABASE_URL=") :].strip().strip('"').strip("'").strip()

        if not cleaned:
            pghost = os.getenv("PGHOST", "").strip()
            pguser = os.getenv("PGUSER", "").strip()
            pgpass = os.getenv("PGPASSWORD", "").strip()
            pgdb = os.getenv("PGDATABASE", "").strip()
            pgport = os.getenv("PGPORT", "5432").strip() or "5432"
            if pghost and pguser and pgdb:
                auth = f"{quote_plus(pguser)}:{quote_plus(pgpass)}" if pgpass else quote_plus(pguser)
                return f"postgresql+psycopg://{auth}@{pghost}:{pgport}/{pgdb}"
            raise ValueError(
                "DATABASE_URL is empty. In Railway, go to your web service Variables tab -> "
                "New Variable -> Add Reference -> select your Postgres service's DATABASE_URL."
            )

        if "${{" in cleaned:
            raise ValueError(
                "DATABASE_URL contains an unresolved Railway reference (${{...}}). "
                "Delete it and re-add it via Railway's 'Add Reference' dropdown so the Postgres service name matches."
            )

        if cleaned.startswith("postgres://"):
            return "postgresql+psycopg://" + cleaned[len("postgres://") :]
        if cleaned.startswith("postgresql://") and "+psycopg" not in cleaned:
            return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
        return cleaned

    @field_validator("onitsha_database_url", mode="before")
    @classmethod
    def normalize_onitsha_database_url(cls, value: str) -> str:
        """Normalize the separately configured Onitsha database URL."""
        cleaned = (value or "").strip().strip('"').strip("'").strip()
        if not cleaned:
            raise ValueError("ONITSHA_DATABASE_URL must point to a separate Onitsha database.")
        if "${{" in cleaned:
            raise ValueError("ONITSHA_DATABASE_URL contains an unresolved Railway reference.")
        if cleaned.startswith("postgres://"):
            return "postgresql+psycopg://" + cleaned[len("postgres://") :]
        if cleaned.startswith("postgresql://") and "+psycopg" not in cleaned:
            return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
        return cleaned

    @model_validator(mode="after")
    def validate_separate_office_databases(self) -> "Settings":
        if not self.onitsha_database_url:
            raise ValueError("ONITSHA_DATABASE_URL must point to a separate Onitsha database.")
        if self.database_url == self.onitsha_database_url:
            raise ValueError("DATABASE_URL and ONITSHA_DATABASE_URL must use separate databases.")
        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
