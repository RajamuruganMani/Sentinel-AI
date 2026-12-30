import base64
import json
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.models import (
    IncidentOrigin,
    IncidentSeverity,
    IncidentStatus,
    ServiceEnvironment,
)


def utc_datetime(value: datetime) -> datetime:
    if value.tzinfo is None:
        raise ValueError("Timestamps must include a timezone")
    return value.astimezone(UTC)


class ServiceCreateRequest(BaseModel):
    slug: str = Field(min_length=2, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    environment: ServiceEnvironment
    enabled: bool = True


class ServiceUpdateRequest(BaseModel):
    slug: str | None = Field(default=None, min_length=2, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    environment: ServiceEnvironment | None = None
    enabled: bool | None = None

    @model_validator(mode="after")
    def require_change(self) -> "ServiceUpdateRequest":
        if all(value is None for value in (self.slug, self.name, self.environment, self.enabled)):
            raise ValueError("Provide at least one service field to update")
        return self


class ServiceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slug: str
    name: str
    environment: ServiceEnvironment
    health: Literal["HEALTHY", "DEGRADED", "DOWN", "UNKNOWN"]
    enabled: bool
    created_at: datetime


class IncidentCreateRequest(BaseModel):
    service_id: UUID
    environment: ServiceEnvironment
    title: str = Field(min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=5000)
    severity: IncidentSeverity
    window_start: datetime
    window_end: datetime

    @model_validator(mode="after")
    def validate_window(self) -> "IncidentCreateRequest":
        start = utc_datetime(self.window_start)
        end = utc_datetime(self.window_end)
        if end <= start:
            raise ValueError("window_end must be after window_start")
        if end - start > timedelta(days=30):
            raise ValueError("Evidence window cannot exceed 30 days")
        if not self.title.strip():
            raise ValueError("title must not be blank")
        if self.description is not None and not self.description.strip():
            self.description = None
        return self


class IncidentUpdateRequest(BaseModel):
    version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=300)
    severity: IncidentSeverity | None = None
    status: IncidentStatus | None = None
    resolution_reason: str | None = Field(default=None, max_length=1000)
    verified_recovery: bool = False
    reopen_reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def require_change(self) -> "IncidentUpdateRequest":
        if all(
            value is None
            for value in (self.title, self.severity, self.status)
        ):
            raise ValueError("Provide a title, severity, or status change")
        if self.title is not None and not self.title.strip():
            raise ValueError("title must not be blank")
        return self


class IncidentAnnotationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def validate_text(self) -> "IncidentAnnotationRequest":
        if not self.text.strip():
            raise ValueError("annotation text must not be blank")
        return self


class IncidentEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    event_type: str
    occurred_at: datetime
    actor_id: UUID | None
    payload: dict[str, object]


class IncidentDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    service_id: UUID
    service_slug: str
    environment: ServiceEnvironment
    title: str
    description: str | None
    severity: IncidentSeverity
    status: IncidentStatus
    origin: IncidentOrigin
    window_start: datetime | None
    window_end: datetime | None
    opened_at: datetime
    last_seen_at: datetime
    resolved_at: datetime | None
    created_by: UUID | None
    version: int
    events: list[IncidentEventResponse]


class IncidentListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    service_id: UUID
    service_slug: str
    environment: ServiceEnvironment
    title: str
    description: str | None
    severity: IncidentSeverity
    status: IncidentStatus
    origin: IncidentOrigin
    window_start: datetime | None
    window_end: datetime | None
    opened_at: datetime
    last_seen_at: datetime
    resolved_at: datetime | None
    created_by: UUID | None
    version: int


class IncidentListResponse(BaseModel):
    items: list[IncidentListItem]
    next_cursor: str | None


def encode_cursor(opened_at: datetime, incident_id: UUID) -> str:
    raw = json.dumps(
        {"opened_at": opened_at.isoformat(), "id": str(incident_id)},
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode_cursor(cursor: str) -> tuple[datetime, UUID]:
    try:
        padding = "=" * (-len(cursor) % 4)
        raw = base64.urlsafe_b64decode(cursor + padding)
        value = json.loads(raw.decode("utf-8"))
        opened_at = datetime.fromisoformat(str(value["opened_at"]))
        if opened_at.tzinfo is None:
            raise ValueError
        return opened_at.astimezone(UTC), UUID(str(value["id"]))
    except (ValueError, TypeError, KeyError, json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("Invalid cursor") from None
