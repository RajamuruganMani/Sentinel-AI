import os

import pytest
from sqlalchemy import text

from app.domain.models import (
    Incident,
    IncidentOrigin,
    IncidentSeverity,
    IncidentStatus,
    Service,
    ServiceEnvironment,
)

pytestmark = pytest.mark.integration


@pytest.fixture
def database_url() -> str | None:
    return os.getenv("DATABASE_URL")


def test_database_connection_is_available(database_url: str | None) -> None:
    if not database_url:
        pytest.skip("DATABASE_URL is required for PostgreSQL integration tests")

    from app.db import check_database_connectivity

    assert check_database_connectivity() is True


def test_migration_revision_and_indexes(database_url: str | None) -> None:
    if not database_url:
        pytest.skip("DATABASE_URL is required for PostgreSQL integration tests")

    from app.db import engine

    with engine.connect() as connection:
        revision = connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        indexes = {
            row[0]
            for row in connection.execute(
                text("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")
            )
        }

    assert revision == "20270101_0005"
    assert "ix_incidents_status_severity_opened" in indexes
    assert "ix_incidents_active_fingerprint" in indexes
    assert "ix_users_role" in indexes
    assert "ix_users_is_active" in indexes
    assert "ix_refresh_sessions_token_family" in indexes
    assert "ix_incident_events_incident_occurred" in indexes
    assert "ix_idempotency_resource" in indexes
    assert "ix_log_events_service_timestamp" in indexes
    assert "ix_ingestion_batches_status" in indexes


def test_service_incident_relationship(database_url: str | None) -> None:
    if not database_url:
        pytest.skip("DATABASE_URL is required for PostgreSQL integration tests")

    from app.db import SessionLocal

    with SessionLocal() as session:
        service = Service(
            slug="order-processing-test",
            name="Order Processing Test",
            environment=ServiceEnvironment.FIXTURE,
        )
        session.add(service)
        session.flush()

        incident = Incident(
            service_id=service.id,
            title="Synthetic database test",
            description="Synthetic fixture",
            severity=IncidentSeverity.P2,
            status=IncidentStatus.OPEN,
            origin=IncidentOrigin.IMPORT,
        )
        session.add(incident)
        session.commit()

        persisted = session.execute(
            text(
                "SELECT i.title, s.slug "
                "FROM incidents i JOIN services s ON s.id = i.service_id "
                "WHERE i.id = :incident_id"
            ),
            {"incident_id": str(incident.id)},
        ).one()
        assert persisted.title == "Synthetic database test"
        assert persisted.slug == "order-processing-test"

        session.delete(incident)
        session.delete(service)
        session.commit()
