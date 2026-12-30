from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.domain.models import IngestionStatus


class LogEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    service_id: UUID
    source: str
    source_event_key: str
    timestamp: datetime
    level: str
    logger: str
    message_redacted: str
    fingerprint: str
    trace_id: str | None
    attributes: dict[str, object]
    ingested_at: datetime


class LogEventListResponse(BaseModel):
    items: list[LogEventResponse]
    next_cursor: str | None


class IngestionBatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    uploader_id: UUID
    source_type: str
    input_digest: str
    status: IngestionStatus
    accepted: int
    rejected: int
    duplicates: int
    sanitized_errors: list[dict[str, object]]
    idempotency_key: str
    created_at: datetime


class LogImportResponse(BaseModel):
    batch_id: UUID
    status: IngestionStatus
    accepted: int
    rejected: int
    duplicates: int
    inline_processing: Literal[True] = True
