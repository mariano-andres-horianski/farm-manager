"""Create telemetry_readings TimescaleDB hypertable.

Revision ID: 0001_create_telemetry_hypertable
Revises:
Create Date: 2026-12-12 12:35:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_create_telemetry_hypertable"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS timescaledb;")
    op.create_table(
        "telemetry_readings",
        sa.Column("device_id", sa.String(length=64), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("family", sa.String(length=32), nullable=False),
        sa.Column("zone_id", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("metrics", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.PrimaryKeyConstraint("device_id", "recorded_at"),
    )
    op.execute(
        "SELECT create_hypertable("
        "'telemetry_readings', 'recorded_at', "
        "chunk_time_interval => INTERVAL '1 day', "
        "if_not_exists => TRUE);"
    )
    op.create_index(
        "ix_telemetry_readings_family",
        "telemetry_readings",
        ["family"],
    )
    op.create_index(
        "ix_telemetry_readings_zone_id",
        "telemetry_readings",
        ["zone_id"],
    )
    op.create_index(
        "ix_telemetry_readings_device_recorded_at",
        "telemetry_readings",
        ["device_id", sa.text("recorded_at DESC")],
    )
    op.create_index(
        "ix_telemetry_readings_zone_recorded_at",
        "telemetry_readings",
        ["zone_id", sa.text("recorded_at DESC")],
    )


def downgrade() -> None:
    op.drop_index("ix_telemetry_readings_zone_recorded_at", table_name="telemetry_readings")
    op.drop_index("ix_telemetry_readings_device_recorded_at", table_name="telemetry_readings")
    op.drop_index("ix_telemetry_readings_zone_id", table_name="telemetry_readings")
    op.drop_index("ix_telemetry_readings_family", table_name="telemetry_readings")
    op.drop_table("telemetry_readings")
