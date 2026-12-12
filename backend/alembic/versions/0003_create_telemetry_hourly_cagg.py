"""Create telemetry_hourly TimescaleDB continuous aggregate.

Revision ID: 0003_create_telemetry_hourly_cagg
Revises: 0002_create_rules_and_alerts
Create Date: 2026-12-12 12:50:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003_telemetry_hourly_cagg"
down_revision: str | Sequence[str] | None = "0002_create_rules_and_alerts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute(
            """
            CREATE MATERIALIZED VIEW IF NOT EXISTS telemetry_hourly
            WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
            SELECT
                time_bucket('1 hour', recorded_at) AS bucket,
                device_id,
                family,
                zone_id,
                COUNT(*) AS reading_count,
                AVG((metrics->>'moisture_pct')::double precision) AS avg_moisture_pct,
                AVG((metrics->>'temp_c')::double precision) AS avg_temp_c,
                AVG((metrics->>'level_pct')::double precision) AS avg_level_pct,
                AVG((metrics->>'flow_l_min')::double precision) AS avg_flow_l_min,
                COALESCE(
                    MAX((metrics->>'total_liters')::double precision)
                    - MIN((metrics->>'total_liters')::double precision),
                    0.0
                ) AS water_dispensed_l,
                AVG((metrics->>'power_watts')::double precision) AS avg_power_watts
            FROM telemetry_readings
            GROUP BY bucket, device_id, family, zone_id
            WITH NO DATA;
            """
        )
        op.execute(
            """
            SELECT add_continuous_aggregate_policy(
                'telemetry_hourly',
                start_offset => INTERVAL '7 days',
                end_offset => INTERVAL '1 minute',
                schedule_interval => INTERVAL '5 minutes',
                if_not_exists => TRUE
            );
            """
        )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("DROP MATERIALIZED VIEW IF EXISTS telemetry_hourly;")
