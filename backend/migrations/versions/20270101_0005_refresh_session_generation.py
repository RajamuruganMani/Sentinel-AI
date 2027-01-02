"""add restart generation binding to refresh sessions

Revision ID: 20270101_0005
Revises: 20261230_0004
Create Date: 2027-01-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20270101_0005"
down_revision: str | Sequence[str] | None = "20261230_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "refresh_sessions",
        sa.Column("session_generation", sa.String(length=64), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("refresh_sessions", "session_generation")
