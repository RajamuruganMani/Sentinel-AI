from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.domain.models import UserRole


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class UserProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    role: UserRole
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None


class AuthLoginResponse(BaseModel):
    user: UserProfile


class UserCreateRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    display_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=12, max_length=128)
    role: UserRole


class UserUpdateRequest(BaseModel):
    role: UserRole | None = None
    is_active: bool | None = None


class APIError(BaseModel):
    code: str
    message: str
    request_id: str
    details: dict[str, object]


class APIErrorResponse(BaseModel):
    error: APIError
