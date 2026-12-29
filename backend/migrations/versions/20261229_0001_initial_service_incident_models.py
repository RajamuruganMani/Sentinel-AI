"""initial service and incident models

Revision ID: 20261229_0001
Revises:
Create Date: 2026-12-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261229_0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "services",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column(
            "environment",
            sa.String(length=20),
            nullable=False,
        ),
        sa.Column("health", sa.String(length=20), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("repo_binding_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "environment IN ('sandbox', 'fixture')",
            name="ck_services_environment",
        ),
        sa.CheckConstraint(
            "health IN ('HEALTHY', 'DEGRADED', 'DOWN', 'UNKNOWN')",
            name="ck_services_health",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_services_enabled", "services", ["enabled"], unique=False)

    op.create_table(
        "incidents",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("service_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("severity", sa.String(length=3), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("origin", sa.String(length=10), nullable=False),
        sa.Column("active_fingerprint", sa.String(length=255), nullable=True),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("window_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "severity IN ('P1', 'P2', 'P3', 'P4')",
            name="ck_incidents_severity",
        ),
        sa.CheckConstraint(
            "status IN ('OPEN', 'INVESTIGATING', 'REVIEW_REQUIRED', "
            "'MITIGATING', 'RESOLVED')",
            name="ck_incidents_status",
        ),
        sa.CheckConstraint(
            "origin IN ('manual', 'auto', 'import')",
            name="ck_incidents_origin",
        ),
        sa.CheckConstraint(
            "window_end IS NULL OR window_start IS NULL OR "
            "window_end >= window_start",
            name="ck_incidents_window",
        ),
        sa.CheckConstraint("version >= 1", name="ck_incidents_version"),
        sa.ForeignKeyConstraint(
            ["service_id"],
            ["services.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_incidents_status_severity_opened",
        "incidents",
        ["status", "severity", "opened_at"],
        unique=False,
    )
    op.create_index(
        "ix_incidents_active_fingerprint",
        "incidents",
        ["active_fingerprint"],
        unique=True,
        postgresql_where=sa.text(
            "active_fingerprint IS NOT NULL AND status != 'RESOLVED'"
        ),
    )


def downgrade() -> None:
    op.drop_index("ix_incidents_active_fingerprint", table_name="incidents")
    op.drop_index("ix_incidents_status_severity_opened", table_name="incidents")
    op.drop_table("incidents")
    op.drop_index("ix_services_enabled", table_name="services")
    op.drop_table("services")
