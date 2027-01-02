from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.cookies import (
    REFRESH_COOKIE,
    clear_auth_cookies,
    set_auth_cookies,
)
from app.auth.csrf import CSRF_ERROR_RESPONSES, check_origin, require_csrf
from app.auth.dependencies import get_current_user
from app.auth.passwords import verify_password
from app.auth.rate_limit import LoginRateLimiter
from app.auth.schemas import AuthLoginResponse, LoginRequest, UserProfile
from app.auth.session_generation import get_session_generation
from app.auth.tokens import (
    create_access_token,
    create_refresh_token,
    hash_refresh_token,
)
from app.config import get_settings
from app.db import get_db
from app.domain.models import RefreshSession, User

router = APIRouter(prefix="/auth", tags=["auth"])

login_limiters: dict[tuple[int, int], LoginRateLimiter] = {}


def get_login_limiter() -> LoginRateLimiter:
    settings = get_settings()
    key = (settings.login_max_attempts, settings.login_window_minutes)
    if key not in login_limiters:
        login_limiters[key] = LoginRateLimiter(*key)
    return login_limiters[key]


def generic_login_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail={
            "code": "INVALID_CREDENTIALS",
            "message": "Email or password is incorrect.",
            "details": {},
        },
    )


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


@router.post("/login", response_model=AuthLoginResponse)
def login(
    request: Request,
    payload: LoginRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> AuthLoginResponse:
    check_origin(request)
    settings = get_settings()
    email = payload.email.strip().lower()
    ip_address = request.client.host if request.client else "unknown"
    limiter = get_login_limiter()
    if limiter.is_limited(email, ip_address):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMITED",
                "message": "Too many login attempts. Try again later.",
                "details": {"retry_after_minutes": settings.login_window_minutes},
            },
        )

    limiter.record_attempt(email, ip_address)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise generic_login_error()
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCOUNT_DISABLED",
                "message": "This account is disabled.",
                "details": {},
            },
        )

    limiter.clear(email, ip_address)
    family = uuid4()
    refresh_token = create_refresh_token()
    expires_at = datetime.now(UTC) + timedelta(days=settings.refresh_token_days)
    session = RefreshSession(
        user_id=user.id,
        token_digest=hash_refresh_token(refresh_token),
        token_family=family,
        session_generation=get_session_generation(),
        expires_at=expires_at,
    )
    db.add(session)
    user.last_login_at = datetime.now(UTC)
    db.commit()
    db.refresh(session)

    access_token = create_access_token(
        settings,
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
        session_id=family,
    )
    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
        secure=settings.cookie_secure,
        access_minutes=settings.access_token_minutes,
        refresh_days=settings.refresh_token_days,
    )
    return AuthLoginResponse(user=UserProfile.model_validate(user))


@router.post("/refresh", responses=CSRF_ERROR_RESPONSES)
def refresh(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> dict[str, str]:
    settings = get_settings()
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED",
                "message": "A refresh session is required.",
                "details": {},
            },
        )

    digest = hash_refresh_token(refresh_token)
    session = db.scalar(select(RefreshSession).where(RefreshSession.token_digest == digest))
    now = datetime.now(UTC)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED",
                "message": "The refresh token is invalid.",
                "details": {},
            },
        )
    if session.session_generation != get_session_generation():
        now = datetime.now(UTC)
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.token_family == session.token_family,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        db.commit()
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "SESSION_RESTARTED",
                "message": "Your session ended when the backend restarted. Sign in again.",
                "details": {},
            },
        )
    if session.revoked_at is not None:
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.token_family == session.token_family,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        db.commit()
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "REFRESH_REUSE",
                "message": "Refresh token reuse detected. The session was revoked.",
                "details": {},
            },
        )
    if as_utc(session.expires_at) <= now:
        session.revoked_at = now
        db.commit()
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "REFRESH_EXPIRED",
                "message": "The refresh session has expired.",
                "details": {},
            },
        )

    user = db.get(User, session.user_id)
    if not user or not user.is_active:
        clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCOUNT_DISABLED",
                "message": "This account is disabled.",
                "details": {},
            },
        )

    session.revoked_at = now
    new_refresh_token = create_refresh_token()
    new_session = RefreshSession(
        user_id=user.id,
        token_digest=hash_refresh_token(new_refresh_token),
        token_family=session.token_family,
        session_generation=get_session_generation(),
        expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
        rotated_from=session.id,
    )
    db.add(new_session)
    db.commit()
    db.refresh(new_session)

    access_token = create_access_token(
        settings,
        user_id=user.id,
        role=user.role.value,
        token_version=user.token_version,
        session_id=session.token_family,
    )
    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=new_refresh_token,
        secure=settings.cookie_secure,
        access_minutes=settings.access_token_minutes,
        refresh_days=settings.refresh_token_days,
    )
    return {"status": "refreshed"}


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=CSRF_ERROR_RESPONSES,
)
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> Response:
    refresh_token = request.cookies.get(REFRESH_COOKIE)
    if refresh_token:
        session = db.scalar(
            select(RefreshSession).where(
                RefreshSession.token_digest == hash_refresh_token(refresh_token)
            )
        )
        if session:
            db.execute(
                update(RefreshSession)
                .where(
                    RefreshSession.token_family == session.token_family,
                    RefreshSession.revoked_at.is_(None),
                )
                .values(revoked_at=datetime.now(UTC))
            )
            db.commit()
    clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=UserProfile)
def me(user: Annotated[User, Depends(get_current_user)]) -> UserProfile:
    return UserProfile.model_validate(user)
