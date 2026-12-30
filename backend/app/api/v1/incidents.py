import hashlib
import json
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.csrf import CSRF_ERROR_RESPONSES, require_csrf
from app.auth.dependencies import require_admin, require_developer, require_viewer
from app.db import get_db
from app.domain.incident_schemas import (
    IncidentAnnotationRequest,
    IncidentCreateRequest,
    IncidentDetailResponse,
    IncidentEventResponse,
    IncidentListItem,
    IncidentListResponse,
    IncidentUpdateRequest,
    ServiceCreateRequest,
    ServiceResponse,
    ServiceUpdateRequest,
    decode_cursor,
    encode_cursor,
)
from app.domain.models import (
    IdempotencyRecord,
    Incident,
    IncidentEvent,
    IncidentOrigin,
    IncidentSeverity,
    IncidentStatus,
    Service,
    ServiceEnvironment,
    User,
)
from app.observability.logging import redact

router = APIRouter()
STATUS_FILTER_QUERY = Query(default=None, alias="status")
SERVICE_FILTER_QUERY = Query(default=None, alias="service")
FROM_TIME_QUERY = Query(default=None, alias="from")
TO_TIME_QUERY = Query(default=None, alias="to")
SEARCH_QUERY = Query(default=None, max_length=200)
LIMIT_QUERY = Query(default=25, ge=1, le=100)


def conflict(code: str, message: str, details: dict[str, object] | None = None) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"code": code, "message": message, "details": details or {}},
    )


def redacted_text(value: str) -> str:
    result = redact(value)
    return result if isinstance(result, str) else str(result)


def canonical_payload(payload: object) -> tuple[str, str]:
    data = payload.model_dump(mode="json") if hasattr(payload, "model_dump") else payload
    canonical = json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return canonical, hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def add_event(
    db: Session,
    incident: Incident,
    actor: User,
    event_type: str,
    payload: dict[str, object],
) -> None:
    db.add(
        IncidentEvent(
            incident_id=incident.id,
            event_type=event_type,
            actor_id=actor.id,
            payload=payload,
        )
    )


def idempotency_header(
    value: Annotated[str | None, Header(alias="Idempotency-Key", max_length=200)] = None,
) -> str | None:
    if value is not None and (not value.strip() or len(value) > 200):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "Idempotency-Key must be a bounded non-blank string.",
                "details": {},
            },
        )
    return value.strip() if value else None


@router.get(
    "/services",
    response_model=list[ServiceResponse],
    tags=["services"],
    description="Viewer, Developer, and Admin users can retrieve services.",
)
def list_services(
    db: Annotated[Session, Depends(get_db)],
    _viewer: Annotated[User, Depends(require_viewer)],
) -> list[ServiceResponse]:
    services = db.scalars(select(Service).order_by(Service.created_at, Service.slug)).all()
    return [ServiceResponse.model_validate(service) for service in services]


@router.post(
    "/services",
    response_model=ServiceResponse,
    status_code=status.HTTP_201_CREATED,
    responses=CSRF_ERROR_RESPONSES,
    tags=["services"],
    description="Admin users only can create services. Requires CSRF.",
)
def create_service(
    payload: ServiceCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> ServiceResponse:
    slug = payload.slug.strip().lower()
    name = redacted_text(payload.name.strip())
    existing = db.scalar(select(Service).where(Service.slug == slug))
    if existing:
        raise conflict("SERVICE_EXISTS", "A service with this identifier already exists.")
    service = Service(
        slug=slug,
        name=name,
        environment=payload.environment,
        enabled=payload.enabled,
    )
    db.add(service)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("SERVICE_EXISTS", "A service with this identifier already exists.") from None
    db.refresh(service)
    return ServiceResponse.model_validate(service)


@router.patch(
    "/services/{service_id}",
    response_model=ServiceResponse,
    responses=CSRF_ERROR_RESPONSES,
    tags=["services"],
    description="Admin users only can update services. Requires CSRF.",
)
def update_service(
    service_id: UUID,
    payload: ServiceUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    _admin: Annotated[User, Depends(require_admin)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> ServiceResponse:
    service = db.get(Service, service_id)
    if not service:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "The service was not found.", "details": {}},
        )
    if payload.slug is not None:
        slug = payload.slug.strip().lower()
        duplicate = db.scalar(
            select(Service).where(Service.slug == slug, Service.id != service.id)
        )
        if duplicate:
            raise conflict("SERVICE_EXISTS", "A service with this identifier already exists.")
        service.slug = slug
    if payload.name is not None:
        service.name = redacted_text(payload.name.strip())
    if payload.environment is not None:
        service.environment = payload.environment
    if payload.enabled is not None:
        service.enabled = payload.enabled
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("SERVICE_EXISTS", "A service with this identifier already exists.") from None
    db.refresh(service)
    return ServiceResponse.model_validate(service)


@router.post(
    "/incidents",
    response_model=IncidentDetailResponse,
    status_code=status.HTTP_201_CREATED,
    responses=CSRF_ERROR_RESPONSES,
    tags=["incidents"],
    description=(
        "Developer and Admin users can create incidents. "
        "Requires CSRF and supports Idempotency-Key."
    ),
)
def create_incident(
    payload: IncidentCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[User, Depends(require_developer)],
    _csrf: Annotated[None, Depends(require_csrf)],
    idempotency_key: Annotated[
        str | None,
        Header(alias="Idempotency-Key", max_length=200),
    ] = None,
) -> IncidentDetailResponse:
    key = idempotency_header(idempotency_key)
    _, request_digest = canonical_payload(payload)
    if key:
        existing = db.scalar(
            select(IdempotencyRecord).where(
                IdempotencyRecord.actor_id == actor.id,
                IdempotencyRecord.operation == "create_incident",
                IdempotencyRecord.key == key,
            )
        )
        if existing:
            if existing.request_digest != request_digest:
                raise conflict(
                    "IDEMPOTENCY_CONFLICT",
                    "The Idempotency-Key was already used with a different request.",
                )
            incident = db.get(Incident, existing.resource_id)
            if incident:
                return incident_detail(db, incident)

    service = db.get(Service, payload.service_id)
    if not service or not service.enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "SERVICE_UNAVAILABLE",
                "message": "The service is unknown or disabled.",
                "details": {},
            },
        )
    if service.environment != payload.environment:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "ENVIRONMENT_MISMATCH",
                "message": "The incident environment does not match the service.",
                "details": {},
            },
        )

    now = datetime.now(UTC)
    incident = Incident(
        service_id=service.id,
        title=redacted_text(payload.title.strip()),
        description=redacted_text(payload.description.strip())
        if payload.description is not None
        else None,
        severity=payload.severity,
        status=IncidentStatus.OPEN,
        origin=IncidentOrigin.MANUAL,
        window_start=payload.window_start.astimezone(UTC),
        window_end=payload.window_end.astimezone(UTC),
        opened_at=now,
        last_seen_at=now,
        created_by=actor.id,
        version=1,
    )
    db.add(incident)
    db.flush()
    add_event(
        db,
        incident,
        actor,
        "created",
        {
            "title": incident.title,
            "severity": incident.severity.value,
            "status": incident.status.value,
            "origin": incident.origin.value,
        },
    )
    if key:
        db.add(
            IdempotencyRecord(
                actor_id=actor.id,
                operation="create_incident",
                key=key,
                request_digest=request_digest,
                resource_type="incident",
                resource_id=incident.id,
                response_snapshot={"id": str(incident.id), "status": "OPEN", "version": 1},
            )
        )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if key:
            existing = db.scalar(
                select(IdempotencyRecord).where(
                    IdempotencyRecord.actor_id == actor.id,
                    IdempotencyRecord.operation == "create_incident",
                    IdempotencyRecord.key == key,
                )
            )
            if existing:
                if existing.request_digest != request_digest:
                    raise conflict(
                        "IDEMPOTENCY_CONFLICT",
                        "The Idempotency-Key was already used with a different request.",
                    ) from None
                incident = db.get(Incident, existing.resource_id)
                if incident:
                    return incident_detail(db, incident)
        raise conflict("INCIDENT_CONFLICT", "The incident could not be created.") from None
    db.refresh(incident)
    return incident_detail(db, incident)


def incident_detail(db: Session, incident: Incident) -> IncidentDetailResponse:
    db.refresh(incident)
    service = db.get(Service, incident.service_id)
    if not service:
        raise HTTPException(status_code=404, detail="The incident service was not found.")
    events = db.scalars(
        select(IncidentEvent)
        .where(IncidentEvent.incident_id == incident.id)
        .order_by(IncidentEvent.occurred_at, IncidentEvent.id)
    ).all()
    return IncidentDetailResponse(
        id=incident.id,
        service_id=incident.service_id,
        service_slug=service.slug,
        environment=service.environment,
        title=incident.title,
        description=incident.description,
        severity=incident.severity,
        status=incident.status,
        origin=incident.origin,
        window_start=incident.window_start,
        window_end=incident.window_end,
        opened_at=incident.opened_at,
        last_seen_at=incident.last_seen_at,
        resolved_at=incident.resolved_at,
        created_by=incident.created_by,
        version=incident.version,
        events=[
            IncidentEventResponse.model_validate(event)
            for event in events
        ],
    )


@router.get(
    "/incidents",
    response_model=IncidentListResponse,
    tags=["incidents"],
    description="Viewer, Developer, and Admin users can list incidents.",
)
def list_incidents(
    db: Annotated[Session, Depends(get_db)],
    _viewer: Annotated[User, Depends(require_viewer)],
    severity: IncidentSeverity | None = None,
    status_filter: IncidentStatus | None = STATUS_FILTER_QUERY,
    service_id: UUID | None = SERVICE_FILTER_QUERY,
    environment: ServiceEnvironment | None = None,
    origin: IncidentOrigin | None = None,
    from_time: datetime | None = FROM_TIME_QUERY,
    to_time: datetime | None = TO_TIME_QUERY,
    search: str | None = SEARCH_QUERY,
    limit: int = LIMIT_QUERY,
    cursor: str | None = None,
) -> IncidentListResponse:
    statement = select(Incident).join(Service, Service.id == Incident.service_id)
    if severity is not None:
        statement = statement.where(Incident.severity == severity)
    if status_filter is not None:
        statement = statement.where(Incident.status == status_filter)
    if service_id is not None:
        statement = statement.where(Incident.service_id == service_id)
    if environment is not None:
        statement = statement.where(Service.environment == environment)
    if origin is not None:
        statement = statement.where(Incident.origin == origin)
    if from_time is not None:
        if from_time.tzinfo is None:
            raise HTTPException(status_code=422, detail="A timezone is required for from.")
        statement = statement.where(Incident.opened_at >= from_time.astimezone(UTC))
    if to_time is not None:
        if to_time.tzinfo is None:
            raise HTTPException(status_code=422, detail="A timezone is required for to.")
        statement = statement.where(Incident.opened_at <= to_time.astimezone(UTC))
    if search is not None:
        text = search.strip()
        if text:
            statement = statement.where(
                or_(Incident.title.ilike(f"%{text}%"), Incident.description.ilike(f"%{text}%"))
            )
    if cursor:
        try:
            cursor_time, cursor_id = decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VALIDATION_ERROR", "message": str(exc), "details": {}},
            ) from exc
        statement = statement.where(
            or_(
                Incident.opened_at < cursor_time,
                (Incident.opened_at == cursor_time) & (Incident.id < cursor_id),
            )
        )
    statement = statement.order_by(Incident.opened_at.desc(), Incident.id.desc()).limit(limit + 1)
    incidents = list(db.scalars(statement).all())
    has_more = len(incidents) > limit
    page = incidents[:limit]
    next_cursor = (
        encode_cursor(page[-1].opened_at, page[-1].id)
        if has_more and page
        else None
    )
    items: list[IncidentListItem] = []
    for incident in page:
        service = db.get(Service, incident.service_id)
        if not service:
            continue
        items.append(
            IncidentListItem(
                id=incident.id,
                service_id=incident.service_id,
                service_slug=service.slug,
                environment=service.environment,
                title=incident.title,
                description=incident.description,
                severity=incident.severity,
                status=incident.status,
                origin=incident.origin,
                window_start=incident.window_start,
                window_end=incident.window_end,
                opened_at=incident.opened_at,
                last_seen_at=incident.last_seen_at,
                resolved_at=incident.resolved_at,
                created_by=incident.created_by,
                version=incident.version,
            )
        )
    return IncidentListResponse(items=items, next_cursor=next_cursor)


@router.get(
    "/incidents/{incident_id}",
    response_model=IncidentDetailResponse,
    tags=["incidents"],
    description="Viewer, Developer, and Admin users can retrieve incident details.",
)
def get_incident(
    incident_id: UUID,
    db: Annotated[Session, Depends(get_db)],
    _viewer: Annotated[User, Depends(require_viewer)],
) -> IncidentDetailResponse:
    incident = db.get(Incident, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "The incident was not found.", "details": {}},
        )
    return incident_detail(db, incident)


ALLOWED_TRANSITIONS: dict[IncidentStatus, set[IncidentStatus]] = {
    IncidentStatus.OPEN: {IncidentStatus.INVESTIGATING},
    IncidentStatus.INVESTIGATING: {IncidentStatus.REVIEW_REQUIRED},
    IncidentStatus.REVIEW_REQUIRED: {
        IncidentStatus.MITIGATING,
        IncidentStatus.INVESTIGATING,
    },
    IncidentStatus.MITIGATING: {
        IncidentStatus.RESOLVED,
        IncidentStatus.REVIEW_REQUIRED,
    },
    IncidentStatus.RESOLVED: {IncidentStatus.OPEN},
}


@router.patch(
    "/incidents/{incident_id}",
    response_model=IncidentDetailResponse,
    responses=CSRF_ERROR_RESPONSES,
    tags=["incidents"],
    description=(
        "Developer and Admin users can update incident title, severity, "
        "or lifecycle state. Requires CSRF."
    ),
)
def update_incident(
    incident_id: UUID,
    payload: IncidentUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[User, Depends(require_developer)],
    _csrf: Annotated[None, Depends(require_csrf)],
) -> IncidentDetailResponse:
    incident = db.get(Incident, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "The incident was not found.", "details": {}},
        )
    if incident.version != payload.version:
        raise conflict(
            "STALE_VERSION",
            "The incident changed; use the latest version.",
            {"current_version": incident.version, "provided_version": payload.version},
        )

    old_status = incident.status
    if payload.status is not None and payload.status != old_status:
        if payload.status not in ALLOWED_TRANSITIONS.get(old_status, set()):
            raise conflict(
                "INVALID_STATE",
                f"Transition from {old_status.value} to {payload.status.value} is not allowed.",
            )
        if payload.status == IncidentStatus.RESOLVED and (
            not payload.verified_recovery
            and not (payload.resolution_reason and payload.resolution_reason.strip())
        ):
            raise conflict(
                "RESOLUTION_REASON_REQUIRED",
                "Resolution requires verified recovery or a documented human reason.",
            )
        if payload.status == IncidentStatus.OPEN and (
            not payload.reopen_reason or not payload.reopen_reason.strip()
        ):
            raise conflict(
                "REOPEN_REASON_REQUIRED",
                "Reopening an incident requires a recorded reason.",
            )

    if payload.title is not None:
        incident.title = redacted_text(payload.title.strip())
    if payload.severity is not None:
        incident.severity = payload.severity
    if payload.status is not None and payload.status != old_status:
        incident.status = payload.status
        if payload.status == IncidentStatus.RESOLVED:
            incident.resolved_at = datetime.now(UTC)
        if payload.status == IncidentStatus.OPEN:
            incident.resolved_at = None
    incident.last_seen_at = datetime.now(UTC)
    incident.version += 1

    add_event(
        db,
        incident,
        actor,
        "modified",
        {
            "title": incident.title,
            "severity": incident.severity.value,
            "old_status": old_status.value,
            "status": incident.status.value,
            "version": incident.version,
        },
    )
    if payload.status is not None and payload.status != old_status:
        event_type = "reopened" if payload.status == IncidentStatus.OPEN else (
            "resolved" if payload.status == IncidentStatus.RESOLVED else "state_changed"
        )
        event_payload: dict[str, object] = {
            "from": old_status.value,
            "to": payload.status.value,
        }
        if payload.status == IncidentStatus.RESOLVED:
            event_payload["resolution_reason"] = (
                redacted_text(payload.resolution_reason.strip())
                if payload.resolution_reason
                else None
            )
            event_payload["verified_recovery"] = payload.verified_recovery
        if payload.status == IncidentStatus.OPEN:
            event_payload["reopen_reason"] = redacted_text(payload.reopen_reason or "")
        add_event(db, incident, actor, event_type, event_payload)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("INCIDENT_CONFLICT", "The incident update could not be applied.") from None
    return incident_detail(db, incident)


@router.post(
    "/incidents/{incident_id}/annotations",
    response_model=IncidentEventResponse,
    status_code=status.HTTP_201_CREATED,
    responses=CSRF_ERROR_RESPONSES,
    tags=["incidents"],
    description=(
        "Developer and Admin users can add annotations. "
        "Requires CSRF and supports Idempotency-Key."
    ),
)
def annotate_incident(
    incident_id: UUID,
    payload: IncidentAnnotationRequest,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[User, Depends(require_developer)],
    _csrf: Annotated[None, Depends(require_csrf)],
    idempotency_key: Annotated[
        str | None,
        Header(alias="Idempotency-Key", max_length=200),
    ] = None,
) -> IncidentEventResponse:
    incident = db.get(Incident, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND", "message": "The incident was not found.", "details": {}},
        )
    key = idempotency_header(idempotency_key)
    _, request_digest = canonical_payload(payload)
    if key:
        existing = db.scalar(
            select(IdempotencyRecord).where(
                IdempotencyRecord.actor_id == actor.id,
                IdempotencyRecord.operation == "annotate_incident",
                IdempotencyRecord.key == key,
            )
        )
        if existing:
            if existing.request_digest != request_digest:
                raise conflict(
                    "IDEMPOTENCY_CONFLICT",
                    "The Idempotency-Key was already used with a different request.",
                )
            event = (
                db.get(IncidentEvent, UUID(str(existing.resource_id)))
                if existing.resource_id
                else None
            )
            if event:
                return IncidentEventResponse.model_validate(event)

    event = IncidentEvent(
        incident_id=incident.id,
        event_type="annotation",
        actor_id=actor.id,
        payload={"text": redacted_text(payload.text.strip())},
    )
    db.add(event)
    db.flush()
    if key:
        db.add(
            IdempotencyRecord(
                actor_id=actor.id,
                operation="annotate_incident",
                key=key,
                request_digest=request_digest,
                resource_type="incident_event",
                resource_id=event.id,
                response_snapshot={"id": str(event.id), "event_type": "annotation"},
            )
        )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("ANNOTATION_CONFLICT", "The annotation could not be recorded.") from None
    db.refresh(event)
    return IncidentEventResponse.model_validate(event)
