import base64
import hashlib
import json
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.auth.csrf import CSRF_ERROR_RESPONSES, require_csrf
from app.auth.dependencies import require_developer, require_viewer
from app.config import get_settings
from app.db import get_db
from app.domain.log_schemas import (
    IngestionBatchResponse,
    LogEventListResponse,
    LogEventResponse,
    LogImportResponse,
)
from app.domain.models import (
    IdempotencyRecord,
    IngestionBatch,
    IngestionStatus,
    LogEvent,
    Service,
    User,
)
from app.logs.parser import (
    normalized_fingerprint,
    parse_jsonl_line,
    parse_source_timezone,
    parse_text_line,
)

router = APIRouter()
ALLOWED_EXTENSIONS = {".jsonl", ".txt", ".log"}
ALLOWED_SOURCES = {"simulator", "fixture", "upload", "collector"}
FROM_LOG_TIME_QUERY = Query(default=None, alias="from")
TO_LOG_TIME_QUERY = Query(default=None, alias="to")
LOG_SEARCH_QUERY = Query(default=None, max_length=200)
LOG_LIMIT_QUERY = Query(default=25, ge=1, le=200)


def encode_log_cursor(timestamp: datetime, event_id: UUID) -> str:
    raw = json.dumps(
        {"timestamp": timestamp.isoformat(), "id": str(event_id)},
        separators=(",", ":"),
    ).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode_log_cursor(cursor: str) -> tuple[datetime, UUID]:
    try:
        padding = "=" * (-len(cursor) % 4)
        raw = base64.urlsafe_b64decode(cursor + padding)
        value = json.loads(raw)
        timestamp = datetime.fromisoformat(str(value["timestamp"]))
        if timestamp.tzinfo is None:
            raise ValueError
        return timestamp.astimezone(UTC), UUID(str(value["id"]))
    except (ValueError, TypeError, KeyError, json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("Invalid cursor") from None


@router.get(
    "/logs",
    response_model=LogEventListResponse,
    tags=["logs"],
    description="Viewer, Developer, and Admin users can retrieve sanitized log events.",
)
def list_logs(
    db: Annotated[Session, Depends(get_db)],
    _viewer: Annotated[User, Depends(require_viewer)],
    service_id: UUID | None = None,
    source: str | None = None,
    level: str | None = None,
    from_time: datetime | None = FROM_LOG_TIME_QUERY,
    to_time: datetime | None = TO_LOG_TIME_QUERY,
    search: str | None = LOG_SEARCH_QUERY,
    limit: int = LOG_LIMIT_QUERY,
    cursor: str | None = None,
) -> LogEventListResponse:
    statement = select(LogEvent)
    if service_id is not None:
        statement = statement.where(LogEvent.service_id == service_id)
    if source is not None:
        source = source.strip().lower()
        if source:
            statement = statement.where(LogEvent.source == source)
    if level is not None:
        normalized_level = level.strip().upper()
        if normalized_level == "WARNING":
            normalized_level = "WARN"
        if normalized_level not in {"TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"}:
            raise api_error(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "VALIDATION_ERROR",
                "The log level is not supported.",
            )
        statement = statement.where(LogEvent.level == normalized_level)
    if from_time is not None:
        if from_time.tzinfo is None:
            raise api_error(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "VALIDATION_ERROR",
                "The from timestamp must include a timezone.",
            )
        statement = statement.where(LogEvent.timestamp >= from_time.astimezone(UTC))
    if to_time is not None:
        if to_time.tzinfo is None:
            raise api_error(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "VALIDATION_ERROR",
                "The to timestamp must include a timezone.",
            )
        statement = statement.where(LogEvent.timestamp <= to_time.astimezone(UTC))
    if search is not None and search.strip():
        text = search.strip()
        statement = statement.where(
            or_(
                LogEvent.message_redacted.ilike(f"%{text}%"),
                LogEvent.logger.ilike(f"%{text}%"),
                LogEvent.source_event_key.ilike(f"%{text}%"),
                LogEvent.trace_id.ilike(f"%{text}%"),
            )
        )
    if cursor:
        try:
            cursor_time, cursor_id = decode_log_cursor(cursor)
        except ValueError as exc:
            raise api_error(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "VALIDATION_ERROR",
                str(exc),
            ) from exc
        statement = statement.where(
            or_(
                LogEvent.timestamp < cursor_time,
                (LogEvent.timestamp == cursor_time) & (LogEvent.id < cursor_id),
            )
        )
    statement = statement.order_by(LogEvent.timestamp.desc(), LogEvent.id.desc()).limit(limit + 1)
    events = list(db.scalars(statement).all())
    has_more = len(events) > limit
    page = events[:limit]
    next_cursor = encode_log_cursor(page[-1].timestamp, page[-1].id) if has_more and page else None
    return LogEventListResponse(
        items=[LogEventResponse.model_validate(event) for event in page],
        next_cursor=next_cursor,
    )


def api_error(
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message, "details": details or {}},
    )


def idempotency_header(
    value: Annotated[str | None, Header(alias="Idempotency-Key", max_length=200)],
) -> str:
    if value is None or not value.strip():
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "VALIDATION_ERROR",
            "Idempotency-Key is required.",
        )
    key = value.strip()
    if len(key) > 200:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "VALIDATION_ERROR",
            "Idempotency-Key is too long.",
        )
    return key


def canonical_request(
    service_id: UUID,
    source: str,
    source_timezone: str,
    input_digest: str,
) -> tuple[str, str]:
    payload = {
        "service_id": str(service_id),
        "source": source,
        "source_timezone": source_timezone,
        "input_digest": input_digest,
    }
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return canonical, hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@router.post(
    "/logs/import",
    response_model=LogImportResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses=CSRF_ERROR_RESPONSES,
    tags=["logs"],
    description=(
        "Developer and Admin users can synchronously ingest a bounded JSONL or UTF-8 text "
        "log file. Requires CSRF and Idempotency-Key."
    ),
)
async def import_logs(
    file: Annotated[UploadFile, File(...)],
    service_id: Annotated[UUID, Form(...)],
    source: Annotated[str, Form(...)],
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[User, Depends(require_developer)],
    _csrf: Annotated[None, Depends(require_csrf)],
    idempotency_key: Annotated[
        str | None,
        Header(alias="Idempotency-Key", max_length=200),
    ] = None,
    source_timezone: Annotated[str, Form()] = "UTC",
) -> LogImportResponse:
    key = idempotency_header(idempotency_key)
    source = source.strip().lower()
    if source not in ALLOWED_SOURCES:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "VALIDATION_ERROR",
            "The source is not allowlisted.",
            {"allowed": sorted(ALLOWED_SOURCES)},
        )

    service = db.get(Service, service_id)
    if service is None or not service.enabled:
        raise api_error(
            status.HTTP_404_NOT_FOUND,
            "SERVICE_UNAVAILABLE",
            "The service is unknown or disabled.",
        )

    filename = file.filename or ""
    suffix = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    suffix = suffix[suffix.rfind(".") :] if "." in suffix else ""
    suffix = suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "UNSUPPORTED_FILE_TYPE",
            "Only JSON Lines (.jsonl) and UTF-8 text (.txt or .log) uploads are allowed.",
        )

    settings = get_settings()
    if file.size is not None and file.size > settings.max_upload_bytes:
        raise api_error(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "UPLOAD_TOO_LARGE",
            "The upload exceeds the maximum size.",
            {"max_upload_bytes": settings.max_upload_bytes},
        )
    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise api_error(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "UPLOAD_TOO_LARGE",
            "The upload exceeds the maximum size.",
            {"max_upload_bytes": settings.max_upload_bytes},
        )
    if b"\x00" in data:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "BINARY_UPLOAD",
            "Binary files are not allowed.",
        )

    try:
        timezone = parse_source_timezone(source_timezone)
        data.decode("utf-8")
    except UnicodeDecodeError:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "INVALID_UTF8",
            "The uploaded file must contain UTF-8 text.",
        ) from None
    except ValueError as exc:
        raise api_error(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "VALIDATION_ERROR",
            str(exc),
        ) from None

    input_digest = hashlib.sha256(data).hexdigest()
    _, request_digest = canonical_request(service.id, source, source_timezone, input_digest)
    existing = db.scalar(
        select(IdempotencyRecord).where(
            IdempotencyRecord.actor_id == actor.id,
            IdempotencyRecord.operation == "import_logs",
            IdempotencyRecord.key == key,
        )
    )
    if existing:
        if existing.request_digest != request_digest:
            raise api_error(
                status.HTTP_409_CONFLICT,
                "IDEMPOTENCY_CONFLICT",
                "The Idempotency-Key was already used with a different request.",
            )
        batch = db.get(IngestionBatch, existing.resource_id)
        if batch:
            return LogImportResponse(
                batch_id=batch.id,
                status=batch.status,
                accepted=batch.accepted,
                rejected=batch.rejected,
                duplicates=batch.duplicates,
            )

    lines = data.splitlines()
    if len(lines) > settings.max_log_lines:
        raise api_error(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "LINE_LIMIT_EXCEEDED",
            "The upload exceeds the maximum line count.",
            {"max_log_lines": settings.max_log_lines},
        )
    for line in lines:
        if len(line) > settings.max_log_line_bytes:
            raise api_error(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                "LINE_TOO_LARGE",
                "An individual log line exceeds the maximum size.",
                {"max_log_line_bytes": settings.max_log_line_bytes},
            )

    batch = IngestionBatch(
        uploader_id=actor.id,
        source_type=source,
        input_digest=input_digest,
        status=IngestionStatus.PROCESSING,
        accepted=0,
        rejected=0,
        duplicates=0,
        sanitized_errors=[],
        idempotency_key=key,
    )
    db.add(batch)
    db.flush()

    accepted = 0
    rejected = 0
    duplicates = 0
    errors: list[dict[str, object]] = []
    seen_keys: set[str] = set()
    json_format = suffix == ".jsonl"

    for line_number, line in enumerate(lines, start=1):
        if not line.strip():
            rejected += 1
            errors.append({"line": line_number, "code": "EMPTY_LINE"})
            continue
        try:
            if json_format:
                record = json.loads(line.decode("utf-8"))
                if not isinstance(record, dict):
                    raise ValueError("JSON Lines rows must be objects")
                record_service = record.get("service_id")
                if record_service is not None:
                    record_service_text = str(record_service)
                    if record_service_text not in {str(service.id), service.slug}:
                        raise ValueError("service_id does not match the registered target service")
                record_environment = record.get("environment")
                if record_environment is not None and record_environment not in {
                    service.environment.value,
                }:
                    raise ValueError("environment does not match the registered service")
                normalized, source_event_key = parse_jsonl_line(line, line_number, timezone)
            else:
                normalized, source_event_key = parse_text_line(line, line_number, timezone)
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError) as exc:
            rejected += 1
            errors.append({"line": line_number, "code": "INVALID_ROW", "message": str(exc)})
            continue

        if source_event_key in seen_keys:
            duplicates += 1
            continue
        seen_keys.add(source_event_key)
        existing_event = db.scalar(
            select(LogEvent).where(
                LogEvent.service_id == service.id,
                LogEvent.source == source,
                LogEvent.source_event_key == source_event_key,
            )
        )
        if existing_event is not None:
            duplicates += 1
            continue

        timestamp = datetime.fromisoformat(str(normalized["timestamp"]))
        level = str(normalized["level"])
        logger = str(normalized["logger"])
        message = str(normalized["message"])
        trace_id = normalized["trace_id"] if isinstance(normalized["trace_id"], str) else None
        attributes = normalized["attributes"]
        if not isinstance(attributes, dict):
            attributes = {}
        fingerprint = normalized_fingerprint(level, logger, message, trace_id)
        db.add(
            LogEvent(
                service_id=service.id,
                source=source,
                source_event_key=source_event_key,
                timestamp=timestamp.astimezone(UTC),
                level=level,
                logger=logger,
                message_redacted=message,
                fingerprint=fingerprint,
                trace_id=trace_id,
                attributes=attributes,
                ingested_at=datetime.now(UTC),
            )
        )
        accepted += 1

    batch.accepted = accepted
    batch.rejected = rejected
    batch.duplicates = duplicates
    batch.sanitized_errors = errors[:200]
    batch.status = IngestionStatus.COMPLETED
    db.add(
        IdempotencyRecord(
            actor_id=actor.id,
            operation="import_logs",
            key=key,
            request_digest=request_digest,
            resource_type="ingestion_batch",
            resource_id=batch.id,
            response_snapshot={
                "id": str(batch.id),
                "status": batch.status.value,
                "accepted": accepted,
                "rejected": rejected,
                "duplicates": duplicates,
            },
        )
    )
    db.commit()
    db.refresh(batch)
    return LogImportResponse(
        batch_id=batch.id,
        status=batch.status,
        accepted=batch.accepted,
        rejected=batch.rejected,
        duplicates=batch.duplicates,
    )


@router.get(
    "/ingestions/{batch_id}",
    response_model=IngestionBatchResponse,
    tags=["logs"],
    description="Developer and Admin users can retrieve inline ingestion batch status.",
)
def get_ingestion(
    batch_id: UUID,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[User, Depends(require_developer)],
) -> IngestionBatchResponse:
    batch = db.get(IngestionBatch, batch_id)
    if batch is None:
        raise api_error(
            status.HTTP_404_NOT_FOUND,
            "NOT_FOUND",
            "The ingestion batch was not found.",
        )
    if actor.role.value != "ADMIN" and batch.uploader_id != actor.id:
        raise api_error(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You cannot view another user's ingestion batch.",
        )
    return IngestionBatchResponse.model_validate(batch)
