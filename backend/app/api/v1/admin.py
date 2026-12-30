from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.csrf import CSRF_ERROR_RESPONSES, require_csrf
from app.auth.dependencies import require_admin
from app.auth.passwords import hash_password
from app.auth.schemas import UserCreateRequest, UserProfile, UserUpdateRequest
from app.db import get_db
from app.domain.models import RefreshSession, User

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=list[UserProfile])
def list_users(
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
) -> list[UserProfile]:
    users = db.scalars(select(User).order_by(User.created_at, User.email)).all()
    return [UserProfile.model_validate(user) for user in users]


@router.post(
    "/users",
    response_model=UserProfile,
    status_code=status.HTTP_201_CREATED,
    responses=CSRF_ERROR_RESPONSES,
)
def create_user(
    payload: UserCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> UserProfile:
    email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "USER_EXISTS",
                "message": "A user with this email already exists.",
                "details": {},
            },
        )

    user = User(
        email=email,
        display_name=payload.display_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "USER_EXISTS",
                "message": "A user with this email already exists.",
                "details": {},
            },
        ) from None
    db.refresh(user)
    return UserProfile.model_validate(user)


@router.patch(
    "/users/{user_id}",
    response_model=UserProfile,
    responses=CSRF_ERROR_RESPONSES,
)
def update_user(
    user_id: UUID,
    payload: UserUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> UserProfile:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "The requested user was not found.",
                "details": {},
            },
        )
    if payload.role is None and payload.is_active is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "INVALID_REQUEST",
                "message": "Provide a role or account status to update.",
                "details": {},
            },
        )

    security_changed = (payload.role is not None and payload.role != user.role) or (
        payload.is_active is not None and payload.is_active != user.is_active
    )
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    user.updated_at = datetime.now(UTC)
    if security_changed:
        user.token_version += 1
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
    db.commit()
    db.refresh(user)
    return UserProfile.model_validate(user)
