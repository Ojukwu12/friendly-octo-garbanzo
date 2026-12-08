from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for all ORM models."""


def _create_engine(database_url: str):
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
            f"Invalid DATABASE_URL (scheme={scheme!r}, len={len(database_url)}). "
            "Check Railway Variables: make sure DATABASE_URL is a valid Postgres connection string "
            "with no extra quotes or unresolved ${{...}}."
        ) from exc


settings = get_settings()
engine = _create_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and close it afterward."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
