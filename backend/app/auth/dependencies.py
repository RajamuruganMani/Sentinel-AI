import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.session_generation import get_session_generation
from app.auth.tokens import decode_access_token
from app.config import get_settings
from app.db import get_db
from app.domain.models import RefreshSession, User, UserRole


def unauthorized(message: str = "Authentication is required.") -> HTTPException:
    return HTTPException(
        status_code=401,
        detail={
            "code": "UNAUTHORIZED",
            "message": message,
            "details": {},
        },
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> User:
    token = request.cookies.get("sentinel_access")
    if not token:
        raise unauthorized()

    settings = get_settings()
    try:
        claims = decode_access_token(settings, token)
        user_id = uuid.UUID(str(claims["sub"]))
        session_id = uuid.UUID(str(claims["sid"]))
        token_version = int(claims["tv"])
        role = str(claims["role"])
        session_generation = str(claims["sg"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise unauthorized("The access token is invalid or expired.") from None

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise unauthorized("The account is disabled or unavailable.")
    if user.token_version != token_version or user.role.value != role:
        raise unauthorized("The access token is no longer valid.")
    if session_generation != get_session_generation():
        raise unauthorized("The session is no longer valid after a backend restart.")

    active_session = db.scalar(
        select(RefreshSession).where(
            RefreshSession.token_family == session_id,
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > datetime.now(UTC),
        )
    )
    if active_session is None:
        raise unauthorized("The session has been revoked.")
    return user


def require_role(
    *allowed_roles: UserRole,
) -> Callable[[User], User]:
    def dependency(
        user: Annotated[User, Depends(get_current_user)],
    ) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "FORBIDDEN",
                    "message": "You do not have permission to perform this action.",
                    "details": {},
                },
            )
        return user

    return dependency


require_viewer = require_role(UserRole.VIEWER, UserRole.DEVELOPER, UserRole.ADMIN)
require_developer = require_role(UserRole.DEVELOPER, UserRole.ADMIN)
require_admin = require_role(UserRole.ADMIN)
