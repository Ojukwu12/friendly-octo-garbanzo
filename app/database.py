from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all ORM models."""


def _create_engine(database_url: str, setting_name: str):
    connect_args = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    try:
        return create_engine(
            database_url,
            pool_pre_ping=True,
            connect_args=connect_args,
        )
    except Exception as exc:
        scheme = database_url.split("://", 1)[0] if "://" in database_url else "<no-scheme>"
        raise RuntimeError(
            f"Invalid {setting_name} (scheme={scheme!r}, len={len(database_url)}). "
            f"Check Railway Variables: make sure {setting_name} is a valid Postgres connection string "
            "with no extra quotes or unresolved ${{...}}."
        ) from exc


settings = get_settings()
engine = _create_engine(settings.database_url, "DATABASE_URL")
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
OFFICE_ENGINES = {
    "awka": engine,
    "onitsha": _create_engine(settings.onitsha_database_url, "ONITSHA_DATABASE_URL"),
}
OFFICE_SESSIONMAKERS = {
    office: sessionmaker(bind=office_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    for office, office_engine in OFFICE_ENGINES.items()
}


def get_auth_db() -> Generator[Session, None, None]:
    """Yield the shared authentication database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
