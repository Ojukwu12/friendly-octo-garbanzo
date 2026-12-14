from collections import defaultdict
from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import secrets
import time

import bcrypt
from fastapi import Depends, HTTPException, Request, status
import jwt
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import OFFICE_SESSIONMAKERS, get_auth_db
from app.models import AdminLoginSession, AdminUser, AppConfig, utc_now

COOKIE_NAME = "access_token"
_cached_jwt_secret: str | None = None

# Simple in-memory brute-force protection for login attempts (per IP)
_FAILED_ATTEMPTS: dict[str, list[float]] = defaultdict(list)
MAX_FAILED_ATTEMPTS = 5
WINDOW_SECONDS = 300


def hash_password(password: str) -> str:
    """Hash a password using bcrypt."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def get_jwt_secret(db: Session) -> str:
    """Return configured JWT secret, or generate and persist one in the database."""
    global _cached_jwt_secret
    settings = get_settings()
    if settings.jwt_secret:
        return settings.jwt_secret
    if _cached_jwt_secret:
        return _cached_jwt_secret

    row = db.get(AppConfig, "jwt_secret")
    if row is None:
        row = AppConfig(key="jwt_secret", value=secrets.token_urlsafe(48))
        db.add(row)
        db.commit()
    _cached_jwt_secret = row.value
    return _cached_jwt_secret


def reset_cached_jwt_secret() -> None:
    """Reset module-level JWT secret cache (used in tests)."""
    global _cached_jwt_secret
    _cached_jwt_secret = None


def create_access_token(
    username: str,
    token_version: int,
    db: Session,
    login_session_id: str,
    office: str | None = None,
) -> str:
    """Create a signed stateless JWT for the super admin."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": username,
        "role": "admin",
        "tv": token_version,
        "sid": login_session_id,
        "office": office,
        "iat": now,
        "exp": now + timedelta(hours=settings.jwt_expire_hours),
    }
    return jwt.encode(payload, get_jwt_secret(db), algorithm=settings.jwt_algorithm)


def create_login_session(admin: AdminUser, db: Session) -> str:
    """Create a revocable server-side record for one login."""
    now = utc_now()
    session_id = secrets.token_urlsafe(32)
    db.add(
        AdminLoginSession(
            id=session_id,
            admin_id=admin.id,
            created_at=now,
            expires_at=now + timedelta(hours=get_settings().jwt_expire_hours),
        )
    )
    db.commit()
    return session_id


def decode_access_token(token: str, db: Session) -> dict:
    """Decode and validate a stateless JWT."""
    settings = get_settings()
    try:
        return jwt.decode(token, get_jwt_secret(db), algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please log in again.",
        ) from exc


def extract_token_from_request(request: Request) -> str | None:
    """Extract JWT from HttpOnly cookie or Authorization Bearer header."""
    token = request.cookies.get(COOKIE_NAME)
    if token:
        return token
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return None


def get_current_admin(request: Request, db: Session = Depends(get_auth_db)) -> str:
    """Stateless JWT dependency ensuring request comes from the authenticated super admin."""
    token = extract_token_from_request(request)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    payload = decode_access_token(token, db)
    if payload.get("role") != "admin" or not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session claims.")
    admin = db.query(AdminUser).filter(AdminUser.username == str(payload["sub"])).first()
    if admin is None or payload.get("tv") != admin.token_version:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has been revoked.")
    login_session_id = payload.get("sid")
    login_session = (
        db.get(AdminLoginSession, login_session_id)
        if isinstance(login_session_id, str)
        else None
    )
    if login_session is None or login_session.admin_id != admin.id or login_session.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has been revoked.")
    expires_at = login_session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session has expired.")
    office = payload.get("office")
    if office is not None and office not in OFFICE_SESSIONMAKERS:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid office session.")
    request.state.office = office
    request.state.session_id = login_session.id
    request.state.admin_id = admin.id
    request.state.admin_username = admin.username
    return admin.username


def get_office_db(
    request: Request,
    auth_db: Session = Depends(get_auth_db),
    _: str = Depends(get_current_admin),
) -> Generator[Session, None, None]:
    """Yield the selected office database session after validating the signed session."""
    office = getattr(request.state, "office", None)
    if office not in OFFICE_SESSIONMAKERS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Select an office before accessing inventory.",
        )
    if office == "awka":
        yield auth_db
        return
    db = OFFICE_SESSIONMAKERS[office]()
    try:
        yield db
    finally:
        db.close()


def get_client_ip(request: Request) -> str:
    """Determine client IP respecting X-Forwarded-For behind Railway proxy."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check_rate_limit(client_ip: str) -> None:
    """Reject login attempts if too many recent failures occurred from this IP."""
    now = time.monotonic()
    recent = [ts for ts in _FAILED_ATTEMPTS[client_ip] if now - ts < WINDOW_SECONDS]
    _FAILED_ATTEMPTS[client_ip] = recent
    if len(recent) >= MAX_FAILED_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please wait 5 minutes and try again.",
        )


def record_failed_attempt(client_ip: str) -> None:
    """Record a failed login timestamp for rate limiting."""
    _FAILED_ATTEMPTS[client_ip].append(time.monotonic())


def clear_failed_attempts(client_ip: str) -> None:
    """Clear rate-limit history after a successful login."""
    _FAILED_ATTEMPTS.pop(client_ip, None)


def should_use_secure_cookie(request: Request) -> bool:
    """Determine whether the auth cookie should carry the Secure flag."""
    setting = get_settings().cookie_secure.lower()
    if setting == "true":
        return True
    if setting == "false":
        return False
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    return proto == "https"


def get_admin_user(db: Session) -> AdminUser | None:
    """Fetch the single super-admin record if initialized."""
    return db.query(AdminUser).first()


def verify_current_admin_password(password: str, db: Session, request: Request) -> AdminUser:
    """Re-check the current admin password for a sensitive operation."""
    client_ip = get_client_ip(request)
    check_rate_limit(client_ip)
    admin = get_admin_user(db)
    if admin is None or not verify_password(password, admin.password_hash):
        record_failed_attempt(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password confirmation failed.",
        )
    clear_failed_attempts(client_ip)
    return admin
