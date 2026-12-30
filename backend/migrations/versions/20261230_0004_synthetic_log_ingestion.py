"""add synthetic log ingestion tables

Revision ID: 20261230_0004
Revises: 20261230_0003
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261230_0004"
down_revision: str | Sequence[str] | None = "20261230_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "log_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("service_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source", sa.String(length=100), nullable=False),
        sa.Column("source_event_key", sa.String(length=255), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("level", sa.String(length=16), nullable=False),
        sa.Column("logger", sa.String(length=255), nullable=False),
        sa.Column("message_redacted", sa.Text(), nullable=False),
        sa.Column("fingerprint", sa.String(length=71), nullable=False),
        sa.Column("trace_id", sa.String(length=255), nullable=True),
        sa.Column("attributes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("ingested_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "level IN ('TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL')",
            name="ck_log_events_level",
        ),
        sa.ForeignKeyConstraint(["service_id"], ["services.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "service_id",
            "source",
            "source_event_key",
            name="uq_log_events_service_source_key",
        ),
    )
    op.create_index(
        "ix_log_events_service_timestamp",
        "log_events",
        ["service_id", "timestamp", "id"],
        unique=False,
    )
    op.create_index(
        "ix_log_events_service_level",
        "log_events",
        ["service_id", "level"],
        unique=False,
    )
    op.create_index("ix_log_events_trace", "log_events", ["trace_id"], unique=False)

    op.create_table(
        "ingestion_batches",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploader_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_type", sa.String(length=100), nullable=False),
        sa.Column("input_digest", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("accepted", sa.Integer(), nullable=False),
        sa.Column("rejected", sa.Integer(), nullable=False),
        sa.Column("duplicates", sa.Integer(), nullable=False),
        sa.Column("sanitized_errors", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("idempotency_key", sa.String(length=200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('RECEIVED', 'PROCESSING', 'COMPLETED', 'FAILED')",
            name="ck_ingestion_batches_status",
        ),
        sa.CheckConstraint("accepted >= 0", name="ck_ingestion_batches_accepted"),
        sa.CheckConstraint("rejected >= 0", name="ck_ingestion_batches_rejected"),
        sa.CheckConstraint("duplicates >= 0", name="ck_ingestion_batches_duplicates"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "uploader_id",
            "idempotency_key",
            name="uq_ingestion_batches_uploader_key",
        ),
    )
    op.create_index(
        "ix_ingestion_batches_status",
        "ingestion_batches",
        ["status"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_batches_created",
        "ingestion_batches",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_ingestion_batches_created", table_name="ingestion_batches")
    op.drop_index("ix_ingestion_batches_status", table_name="ingestion_batches")
    op.drop_table("ingestion_batches")
    op.drop_index("ix_log_events_trace", table_name="log_events")
    op.drop_index("ix_log_events_service_level", table_name="log_events")
    op.drop_index("ix_log_events_service_timestamp", table_name="log_events")
    op.drop_table("log_events")
