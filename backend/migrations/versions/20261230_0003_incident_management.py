"""add incident management event and idempotency tables

Revision ID: 20261230_0003
Revises: 20261230_0002
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261230_0003"
down_revision: str | Sequence[str] | None = "20261230_0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_foreign_key(
        "fk_incidents_created_by_users",
        "incidents",
        "users",
        ["created_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_table(
        "incident_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(length=50), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["incident_id"], ["incidents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_incident_events_incident_occurred",
        "incident_events",
        ["incident_id", "occurred_at"],
        unique=False,
    )
    op.create_index("ix_incident_events_actor", "incident_events", ["actor_id"], unique=False)

    op.create_table(
        "idempotency_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("operation", sa.String(length=100), nullable=False),
        sa.Column("key", sa.String(length=200), nullable=False),
        sa.Column("request_digest", sa.String(length=64), nullable=False),
        sa.Column("resource_type", sa.String(length=50), nullable=False),
        sa.Column("resource_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("response_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "actor_id",
            "operation",
            "key",
            name="uq_idempotency_actor_operation_key",
        ),
    )
    op.create_index(
        "ix_idempotency_resource",
        "idempotency_records",
        ["resource_type", "resource_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_idempotency_resource", table_name="idempotency_records")
    op.drop_table("idempotency_records")
    op.drop_index("ix_incident_events_actor", table_name="incident_events")
    op.drop_index("ix_incident_events_incident_occurred", table_name="incident_events")
    op.drop_table("incident_events")
    op.drop_constraint("fk_incidents_created_by_users", "incidents", type_="foreignkey")
