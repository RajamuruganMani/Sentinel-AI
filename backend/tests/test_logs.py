from collections.abc import Iterator
from pathlib import Path
from typing import cast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth.cookies import CSRF_COOKIE
from app.auth.passwords import hash_password
from app.db import Base, get_db
from app.domain.models import IngestionBatch, LogEvent, User, UserRole
from app.main import app

ORIGIN = "http://localhost:3000"
FIXTURE_ROOT = Path(__file__).resolve().parents[2] / "fixtures" / "scenarios"


@pytest.fixture
def log_context() -> Iterator[tuple[TestClient, sessionmaker[Session]]]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, class_=Session, expire_on_commit=False)

    def override_get_db() -> Iterator[Session]:
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield client, sessions
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def create_user(sessions: sessionmaker[Session], email: str, role: UserRole) -> User:
    with sessions() as db:
        user = User(
            email=email,
            display_name=email.split("@")[0],
            password_hash=hash_password("Log-Test-Password!"),
            role=role,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user


def login(client: TestClient, email: str) -> str:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Log-Test-Password!"},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200
    csrf = client.cookies.get(CSRF_COOKIE)
    assert csrf
    return csrf


def headers(csrf: str, key: str) -> dict[str, str]:
    return {"Origin": ORIGIN, "X-CSRF-Token": csrf, "Idempotency-Key": key}


def create_service(
    client: TestClient,
    sessions: sessionmaker[Session],
    csrf: str,
) -> dict[str, object]:
    del sessions
    response = client.post(
        "/api/v1/services",
        json={
            "slug": "order-processing",
            "name": "Order Processing Service",
            "environment": "fixture",
            "enabled": True,
        },
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert response.status_code == 201
    return cast(dict[str, object], response.json())


def test_jsonl_import_inline_idempotency_and_duplicate_count(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    create_user(sessions, "viewer@test.local", UserRole.VIEWER)

    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})

    developer_csrf = login(client, "developer@test.local")
    fixture = (FIXTURE_ROOT / "SC-01" / "logs.jsonl").read_bytes()
    response = client.post(
        "/api/v1/logs/import",
        data={
            "service_id": str(service["id"]),
            "source": "fixture",
            "source_timezone": "UTC",
        },
        files={"file": ("logs.jsonl", fixture, "application/json")},
        headers=headers(developer_csrf, "fixture-import-1"),
    )
    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "COMPLETED"
    assert body["accepted"] == 6
    assert body["rejected"] == 0
    assert body["duplicates"] == 0
    assert body["inline_processing"] is True

    repeated = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.jsonl", fixture, "application/json")},
        headers=headers(developer_csrf, "fixture-import-1"),
    )
    assert repeated.status_code == 202
    assert repeated.json()["batch_id"] == body["batch_id"]

    duplicate = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.jsonl", fixture, "application/json")},
        headers=headers(developer_csrf, "fixture-import-2"),
    )
    assert duplicate.status_code == 202
    assert duplicate.json()["accepted"] == 0
    assert duplicate.json()["duplicates"] == 6

    with sessions() as db:
        events = db.scalars(select(LogEvent)).all()
        batches = db.scalars(select(IngestionBatch)).all()
    assert len(events) == 6
    assert len(batches) == 2


def test_utf8_text_import_permissions_and_limits(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    create_user(sessions, "viewer@test.local", UserRole.VIEWER)

    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})

    viewer_csrf = login(client, "viewer@test.local")
    forbidden = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.txt", b"synthetic text", "text/plain")},
        headers=headers(viewer_csrf, "viewer-key"),
    )
    assert forbidden.status_code == 403

    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": viewer_csrf})
    developer_csrf = login(client, "developer@test.local")
    text_fixture = (FIXTURE_ROOT / "SC-01" / "order-processing.txt").read_bytes()
    imported = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("order-processing.txt", text_fixture, "text/plain")},
        headers=headers(developer_csrf, "text-import-1"),
    )
    assert imported.status_code == 202
    assert imported.json()["accepted"] == 6

    oversized = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.txt", b"x" * 5_242_881, "text/plain")},
        headers=headers(developer_csrf, "oversize-key"),
    )
    assert oversized.status_code == 413


def test_malformed_jsonl_is_rejected_safely(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})
    developer_csrf = login(client, "developer@test.local")

    response = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.jsonl", b'{"timestamp":"bad"}\n', "application/json")},
        headers=headers(developer_csrf, "malformed-key"),
    )
    assert response.status_code == 202
    assert response.json()["accepted"] == 0
    assert response.json()["rejected"] == 1


def test_fixture_generator_is_deterministic_and_synthetic() -> None:
    from scripts.generate_fixtures import generate_events

    first = generate_events("SC-01", 42)
    second = generate_events("SC-01", 42)
    assert first == second
    assert all(event["source"] == "fixture" for event in first)
    assert all(event["environment"] == "fixture" for event in first)
    assert all("[synthetic]" in str(event["message"]) for event in first)


def test_log_list_viewer_filters_search_and_cursor(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    create_user(sessions, "viewer@test.local", UserRole.VIEWER)

    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})
    developer_csrf = login(client, "developer@test.local")
    fixture = (FIXTURE_ROOT / "SC-01" / "logs.jsonl").read_bytes()
    imported = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.jsonl", fixture, "application/json")},
        headers=headers(developer_csrf, "list-import-key"),
    )
    assert imported.status_code == 202

    client.post(
        "/api/v1/auth/logout",
        headers={"Origin": ORIGIN, "X-CSRF-Token": developer_csrf},
    )
    viewer_csrf = login(client, "viewer@test.local")
    del viewer_csrf

    filtered = client.get(
        "/api/v1/logs",
        params={
            "service_id": str(service["id"]),
            "source": "fixture",
            "level": "ERROR",
            "search": "acquisition",
            "limit": 1,
        },
        headers={"Origin": ORIGIN},
    )
    assert filtered.status_code == 200
    body = filtered.json()
    assert len(body["items"]) == 1
    assert body["items"][0]["level"] == "ERROR"
    assert "acquisition" in body["items"][0]["message_redacted"].lower()
    assert body["items"][0]["attributes"]["synthetic"] is True

    forbidden_mutation = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.jsonl", fixture, "application/json")},
        headers={"Origin": ORIGIN, "X-CSRF-Token": "invalid"},
    )
    assert forbidden_mutation.status_code == 403


def test_upload_boundaries_redaction_idempotency_conflict_and_mime(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})
    developer_csrf = login(client, "developer@test.local")

    secret_jsonl = (
        b'{"timestamp":"2026-12-29T04:00:00Z","level":"INFO","logger":"fixture",'
        b'"message":"synthetic password=fixture-secret","attributes":{"token":"fixture-token"}}\n'
    )
    imported = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.jsonl", secret_jsonl, "text/plain")},
        headers=headers(developer_csrf, "redaction-key"),
    )
    assert imported.status_code == 202
    listed = client.get("/api/v1/logs", headers={"Origin": ORIGIN})
    assert listed.status_code == 200
    event = listed.json()["items"][0]
    assert "[REDACTED]" in event["message_redacted"]
    assert event["attributes"]["token"] == "[REDACTED]"

    conflict = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture", "source_timezone": "UTC"},
        files={"file": ("logs.jsonl", b"{}", "application/json")},
        headers=headers(developer_csrf, "redaction-key"),
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    unsupported = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.zip", b"not-an-archive", "application/zip")},
        headers=headers(developer_csrf, "unsupported-key"),
    )
    assert unsupported.status_code == 422

    binary = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.txt", b"\x00\x01\x02", "text/plain")},
        headers=headers(developer_csrf, "binary-key"),
    )
    assert binary.status_code == 422
    assert binary.json()["error"]["code"] == "BINARY_UPLOAD"


def test_line_limits_and_timezone_validation(
    log_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = log_context
    create_user(sessions, "admin@test.local", UserRole.ADMIN)
    create_user(sessions, "developer@test.local", UserRole.DEVELOPER)
    admin_csrf = login(client, "admin@test.local")
    service = create_service(client, sessions, admin_csrf)
    client.post("/api/v1/auth/logout", headers={"Origin": ORIGIN, "X-CSRF-Token": admin_csrf})
    developer_csrf = login(client, "developer@test.local")

    long_line = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.txt", b"x" * 16_385, "text/plain")},
        headers=headers(developer_csrf, "long-line-key"),
    )
    assert long_line.status_code == 413
    assert long_line.json()["error"]["code"] == "LINE_TOO_LARGE"

    too_many_lines = client.post(
        "/api/v1/logs/import",
        data={"service_id": str(service["id"]), "source": "fixture"},
        files={"file": ("logs.jsonl", b"{}\n" * 10_001, "application/json")},
        headers=headers(developer_csrf, "many-lines-key"),
    )
    assert too_many_lines.status_code == 413
    assert too_many_lines.json()["error"]["code"] == "LINE_LIMIT_EXCEEDED"

    invalid_timezone = client.post(
        "/api/v1/logs/import",
        data={
            "service_id": str(service["id"]),
            "source": "fixture",
            "source_timezone": "Mars/Olympus",
        },
        files={"file": ("logs.txt", b"synthetic text", "text/plain")},
        headers=headers(developer_csrf, "timezone-key"),
    )
    assert invalid_timezone.status_code == 422
