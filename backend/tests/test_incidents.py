import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import cast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1.auth import login_limiters
from app.auth.cookies import CSRF_COOKIE
from app.auth.passwords import hash_password
from app.db import Base, get_db
from app.domain.models import User, UserRole
from app.main import app

ORIGIN = "http://localhost:3000"


@pytest.fixture
def incident_context() -> Iterator[tuple[TestClient, sessionmaker[Session]]]:
    login_limiters.clear()
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, class_=Session, expire_on_commit=False)

    def override_get_db() -> Iterator[Session]:
        with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, session_factory
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def create_user(
    sessions: sessionmaker[Session],
    email: str,
    role: UserRole,
) -> User:
    with sessions() as db:
        user = User(
            email=email,
            display_name=email.split("@")[0],
            password_hash=hash_password("Incident-Test-Password!"),
            role=role,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user


def login(client: TestClient, email: str) -> str:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Incident-Test-Password!"},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(CSRF_COOKIE)
    assert csrf
    return csrf


def protected_headers(
    client: TestClient,
    csrf: str,
    idempotency: str | None = None,
) -> dict[str, str]:
    headers = {"Origin": ORIGIN, "X-CSRF-Token": csrf}
    if idempotency:
        headers["Idempotency-Key"] = idempotency
    return headers


def create_service(
    client: TestClient,
    sessions: sessionmaker[Session],
    csrf: str,
    slug: str = "order-processing",
) -> dict[str, object]:
    del sessions
    response = client.post(
        "/api/v1/services",
        json={"slug": slug, "name": "Order Processing", "environment": "fixture", "enabled": True},
        headers=protected_headers(client, csrf),
    )
    assert response.status_code == 201
    return cast(dict[str, object], response.json())


def test_incident_service_filter_uses_service_uuid(
    incident_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = incident_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    admin_csrf = login(client, "admin@test.local")
    order = create_service(client, sessions, admin_csrf, slug="order-processing")
    payment = create_service(client, sessions, admin_csrf, slug="payment-gateway")
    now = datetime.now(UTC)

    order_incident = client.post(
        "/api/v1/incidents",
        json={
            "service_id": order["id"],
            "environment": "fixture",
            "title": "Order incident",
            "severity": "P2",
            "window_start": (now - timedelta(minutes=5)).isoformat(),
            "window_end": now.isoformat(),
        },
        headers=protected_headers(client, admin_csrf, "order-filter-key"),
    )
    payment_incident = client.post(
        "/api/v1/incidents",
        json={
            "service_id": payment["id"],
            "environment": "fixture",
            "title": "Payment incident",
            "severity": "P1",
            "window_start": (now - timedelta(minutes=5)).isoformat(),
            "window_end": now.isoformat(),
        },
        headers=protected_headers(client, admin_csrf, "payment-filter-key"),
    )
    assert order_incident.status_code == 201
    assert payment_incident.status_code == 201

    filtered = client.get(
        "/api/v1/incidents",
        params={"service": str(payment["id"]), "limit": 25},
    )
    assert filtered.status_code == 200
    items = filtered.json()["items"]
    assert [item["title"] for item in items] == ["Payment incident"]

    all_services = client.get("/api/v1/incidents", params={"limit": 25})
    assert all_services.status_code == 200
    titles = {item["title"] for item in all_services.json()["items"]}
    assert {"Order incident", "Payment incident"} <= titles


def test_service_permissions_create_update_and_duplicate(
    incident_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = incident_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    create_user(sessions, "viewer@test.local", UserRole.VIEWER)

    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    service_id = str(service["id"])

    duplicate = client.post(
        "/api/v1/services",
        json={"slug": "order-processing", "name": "Duplicate", "environment": "fixture"},
        headers=protected_headers(client, admin_csrf),
    )
    assert duplicate.status_code == 409

    update = client.patch(
        f"/api/v1/services/{service_id}",
        json={"enabled": False},
        headers=protected_headers(client, admin_csrf),
    )
    assert update.status_code == 200
    assert update.json()["enabled"] is False

    client.post("/api/v1/auth/logout", headers=protected_headers(client, admin_csrf))
    viewer_csrf = login(client, "viewer@test.local")
    read = client.get("/api/v1/services", headers={"Origin": ORIGIN})
    assert read.status_code == 200
    mutate = client.post(
        "/api/v1/services",
        json={"slug": "viewer-created", "name": "No", "environment": "sandbox"},
        headers=protected_headers(client, viewer_csrf),
    )
    assert mutate.status_code == 403


def test_incident_create_idempotency_filter_update_annotation(
    incident_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = incident_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)

    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post(
        "/api/v1/auth/logout",
        headers=protected_headers(client, admin_csrf),
    )

    developer_csrf = login(client, "developer@test.local")
    now = datetime.now(UTC)
    payload = {
        "service_id": service["id"],
        "environment": "fixture",
        "title": "Synthetic error spike",
        "description": "No credentials: password=test",
        "severity": "P2",
        "window_start": (now - timedelta(minutes=5)).isoformat(),
        "window_end": now.isoformat(),
    }
    headers = protected_headers(client, developer_csrf, "incident-key-1")
    created = client.post("/api/v1/incidents", json=payload, headers=headers)
    assert created.status_code == 201
    incident = created.json()
    assert incident["status"] == "OPEN"
    assert incident["created_by"]
    assert "description" in incident

    repeated = client.post("/api/v1/incidents", json=payload, headers=headers)
    assert repeated.status_code == 201
    assert repeated.json()["id"] == incident["id"]
    assert repeated.json()["version"] == 1

    conflict_payload = dict(payload)
    conflict_payload["title"] = "Different title"
    conflict = client.post(
        "/api/v1/incidents",
        json=conflict_payload,
        headers=headers,
    )
    assert conflict.status_code == 409

    listed = client.get(
        "/api/v1/incidents",
        params={"severity": "P2", "status": "OPEN", "search": "Synthetic"},
    )
    assert listed.status_code == 200
    assert listed.json()["items"][0]["id"] == incident["id"]

    stale = client.patch(
        f"/api/v1/incidents/{incident['id']}",
        json={"version": 1, "status": "INVESTIGATING"},
        headers=protected_headers(client, developer_csrf),
    )
    assert stale.status_code == 200
    assert stale.json()["status"] == "INVESTIGATING"
    assert stale.json()["version"] == 2

    stale_again = client.patch(
        f"/api/v1/incidents/{incident['id']}",
        json={"version": 1, "title": "Stale update"},
        headers=protected_headers(client, developer_csrf),
    )
    assert stale_again.status_code == 409

    illegal = client.patch(
        f"/api/v1/incidents/{incident['id']}",
        json={"version": 2, "status": "RESOLVED", "resolution_reason": "Recovered"},
        headers=protected_headers(client, developer_csrf),
    )
    assert illegal.status_code == 409

    annotation = client.post(
        f"/api/v1/incidents/{incident['id']}/annotations",
        json={"text": "Observed password=test during review"},
        headers=protected_headers(client, developer_csrf, "annotation-key-1"),
    )
    assert annotation.status_code == 201
    assert "[REDACTED]" in annotation.json()["payload"]["text"]


def test_invalid_window_disabled_service_and_viewer_restrictions(
    incident_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = incident_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "viewer@test.local", UserRole.VIEWER)
    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers=protected_headers(client, admin_csrf))

    viewer_csrf = login(client, "viewer@test.local")
    now = datetime.now(UTC)
    create_attempt = client.post(
        "/api/v1/incidents",
        json={
            "service_id": service["id"],
            "environment": "fixture",
            "title": "Viewer incident",
            "severity": "P3",
            "window_start": now.isoformat(),
            "window_end": (now + timedelta(minutes=5)).isoformat(),
        },
        headers=protected_headers(client, viewer_csrf),
    )
    assert create_attempt.status_code == 403

    client.post("/api/v1/auth/logout", headers=protected_headers(client, viewer_csrf))
    admin_csrf = login(client, "admin@test.local")
    disabled = client.patch(
        f"/api/v1/services/{service['id']}",
        json={"enabled": False},
        headers=protected_headers(client, admin_csrf),
    )
    assert disabled.status_code == 200
    client.post("/api/v1/auth/logout", headers=protected_headers(client, admin_csrf))
    create_user(sessions, "developer2@test.local", UserRole.DEVELOPER)
    developer_csrf = login(client, "developer2@test.local")
    invalid = client.post(
        "/api/v1/incidents",
        json={
            "service_id": service["id"],
            "environment": "fixture",
            "title": " ",
            "severity": "P3",
            "window_start": now.isoformat(),
            "window_end": now.isoformat(),
        },
        headers=protected_headers(client, developer_csrf),
    )
    assert invalid.status_code == 422


def test_missing_incident_and_resolution_reopen_rules(
    incident_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = incident_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    missing = client.get(f"/api/v1/incidents/{uuid.uuid4()}")
    assert missing.status_code == 404

    now = datetime.now(UTC)
    payload = {
        "service_id": service["id"],
        "environment": "fixture",
        "title": "Lifecycle incident",
        "severity": "P1",
        "window_start": (now - timedelta(minutes=10)).isoformat(),
        "window_end": now.isoformat(),
    }
    created = client.post(
        "/api/v1/incidents",
        json=payload,
        headers=protected_headers(client, admin_csrf, "lifecycle-key"),
    )
    assert created.status_code == 201
    incident_id = created.json()["id"]
    version = 1

    for new_status in ("INVESTIGATING", "REVIEW_REQUIRED", "MITIGATING"):
        version += 1
        response = client.patch(
            f"/api/v1/incidents/{incident_id}",
            json={"version": version - 1, "status": new_status},
            headers=protected_headers(client, admin_csrf),
        )
        assert response.status_code == 200

    no_reason = client.patch(
        f"/api/v1/incidents/{incident_id}",
        json={"version": 4, "status": "RESOLVED"},
        headers=protected_headers(client, admin_csrf),
    )
    assert no_reason.status_code == 409

    resolved = client.patch(
        f"/api/v1/incidents/{incident_id}",
        json={
            "version": 4,
            "status": "RESOLVED",
            "resolution_reason": "Human verification confirmed recovery.",
        },
        headers=protected_headers(client, admin_csrf),
    )
    assert resolved.status_code == 200
    assert resolved.json()["resolved_at"]

    no_reopen_reason = client.patch(
        f"/api/v1/incidents/{incident_id}",
        json={"version": 5, "status": "OPEN"},
        headers=protected_headers(client, admin_csrf),
    )
    assert no_reopen_reason.status_code == 409

    reopened = client.patch(
        f"/api/v1/incidents/{incident_id}",
        json={
            "version": 5,
            "status": "OPEN",
            "reopen_reason": "Synthetic error recurred.",
        },
        headers=protected_headers(client, admin_csrf),
    )
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "OPEN"
