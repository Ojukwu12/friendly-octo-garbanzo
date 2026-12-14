from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.auth import (
    COOKIE_NAME,
    check_rate_limit,
    clear_failed_attempts,
    create_access_token,
    create_login_session,
    decode_access_token,
    extract_token_from_request,
    get_admin_user,
    get_client_ip,
    get_current_admin,
    hash_password,
    record_failed_attempt,
    should_use_secure_cookie,
    verify_password,
)
from app.config import get_settings
from app.database import get_auth_db
from app.models import AdminLoginSession, AdminUser
from app.schemas import (
    AuthStatusResponse,
    ChangeCredentialsRequest,
    LoginRequest,
    OfficeSelectionRequest,
    SetupRequest,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _set_auth_cookie(response: Response, request: Request, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=should_use_secure_cookie(request),
        max_age=settings.jwt_expire_hours * 3600,
        path="/",
    )


@router.get("/status", response_model=AuthStatusResponse)
def auth_status(request: Request, db: Session = Depends(get_auth_db)) -> AuthStatusResponse:
    """Report whether initial setup is needed and whether current session is valid."""
    admin = get_admin_user(db)
    if admin is None:
        return AuthStatusResponse(needs_setup=True, authenticated=False, username=None)

    if not extract_token_from_request(request):
        return AuthStatusResponse(needs_setup=False, authenticated=False, username=None)

    try:
        username = get_current_admin(request, db)
        return AuthStatusResponse(
            needs_setup=False,
            authenticated=True,
            username=username,
            office=request.state.office,
        )
    except HTTPException:
        return AuthStatusResponse(needs_setup=False, authenticated=False, username=None)


@router.post("/setup", response_model=AuthStatusResponse)
def initial_setup(
    body: SetupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_auth_db),
) -> AuthStatusResponse:
    """One-time super-admin setup when no admin user exists yet."""
    if get_admin_user(db) is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin account is already configured.",
        )

    username = body.username.strip().lower()
    if len(username) < 2:
        raise HTTPException(status_code=400, detail="Username must be at least 2 characters.")

    admin = AdminUser(username=username, password_hash=hash_password(body.password))
    db.add(admin)
    db.commit()
    db.refresh(admin)

    session_id = create_login_session(admin, db)
    token = create_access_token(admin.username, admin.token_version, db, session_id)
    _set_auth_cookie(response, request, token)
    return AuthStatusResponse(needs_setup=False, authenticated=True, username=admin.username)


@router.post("/login", response_model=AuthStatusResponse)
def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_auth_db),
) -> AuthStatusResponse:
    """Authenticate super admin and issue stateless JWT in HttpOnly cookie."""
    client_ip = get_client_ip(request)
    check_rate_limit(client_ip)

    admin = get_admin_user(db)
    if admin is None:
        raise HTTPException(status_code=400, detail="Initial setup has not been completed yet.")

    submitted_user = body.username.strip().lower()
    if submitted_user != admin.username.lower() or not verify_password(body.password, admin.password_hash):
        record_failed_attempt(client_ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    clear_failed_attempts(client_ip)
    session_id = create_login_session(admin, db)
    token = create_access_token(admin.username, admin.token_version, db, session_id)
    _set_auth_cookie(response, request, token)
    return AuthStatusResponse(needs_setup=False, authenticated=True, username=admin.username)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_auth_db),
) -> dict:
    """Clear the session cookie."""
    token = extract_token_from_request(request)
    if token:
        try:
            payload = decode_access_token(token, db)
        except HTTPException:
            payload = {}
        session_id = payload.get("sid")
        login_session = db.get(AdminLoginSession, session_id) if isinstance(session_id, str) else None
        if login_session is not None and login_session.revoked_at is None:
            login_session.revoked_at = datetime.now(timezone.utc)
            db.commit()

    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="lax",
        secure=should_use_secure_cookie(request),
    )
    return {"ok": True}


@router.post("/select-office", response_model=AuthStatusResponse)
def select_office(
    body: OfficeSelectionRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_auth_db),
    username: str = Depends(get_current_admin),
) -> AuthStatusResponse:
    """Bind the authenticated session to one office's database."""
    admin = get_admin_user(db)
    if admin is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin account not found.")

    token = create_access_token(
        admin.username,
        admin.token_version,
        db,
        request.state.session_id,
        office=body.office,
    )
    _set_auth_cookie(response, request, token)
    return AuthStatusResponse(
        needs_setup=False,
        authenticated=True,
        username=username,
        office=body.office,
    )


@router.post("/change-credentials", response_model=AuthStatusResponse)
def change_credentials(
    body: ChangeCredentialsRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_auth_db),
    _: str = Depends(get_current_admin),
) -> AuthStatusResponse:
    """Update super-admin username and/or password after verifying current password."""
    admin = get_admin_user(db)
    if admin is None:
        raise HTTPException(status_code=404, detail="Admin account not found.")

    if not verify_password(body.current_password, admin.password_hash):
        raise HTTPException(status_code=401, detail="Current password is incorrect.")

    if body.new_username is not None:
        cleaned = body.new_username.strip().lower()
        if len(cleaned) < 2:
            raise HTTPException(status_code=400, detail="Username must be at least 2 characters.")
        admin.username = cleaned

    if body.new_password is not None:
        admin.password_hash = hash_password(body.new_password)

    admin.token_version += 1
    db.commit()
    db.refresh(admin)

    token = create_access_token(
        admin.username,
        admin.token_version,
        db,
        request.state.session_id,
        office=getattr(request.state, "office", None),
    )
    _set_auth_cookie(response, request, token)
    return AuthStatusResponse(
        needs_setup=False,
        authenticated=True,
        username=admin.username,
        office=getattr(request.state, "office", None),
    )
