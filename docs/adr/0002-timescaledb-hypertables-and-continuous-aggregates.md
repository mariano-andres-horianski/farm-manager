# ADR-0002: Single PostgreSQL 16 + TimescaleDB Store for Relational & Time-Series Data

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

AgriPulse requires two distinct persistence patterns:

1. **ACID relational state:** User accounts (`users`), IF-THEN automation rules (`automation_rules`), and alert lifecycle records (`alerts` with deduplication and acknowledgement notes).
2. **High-frequency time-series storage and analytical rollups:** Device telemetry batches arriving every simulation tick across multiple device families, plus hourly aggregates (`telemetry_hourly`) powering analytics charts and CSV/PDF executive reports.

Operating separate OLTP and TSDB engines would double backup/migration complexity in a compact Compose stack.

## Decision

Consolidate relational and time-series persistence on a single `timescale/timescaledb:latest-pg16` database container (`db`, internal `:5432`, host `:5433`), accessed through async SQLAlchemy 2.0 + `asyncpg` and versioned via Alembic migrations `0001`–`0004`:

- **Hypertable (`0001_create_telemetry_hypertable`):** `telemetry_readings` stores `(device_id, recorded_at)` as a composite primary key, indexed by `(device_id, recorded_at DESC)` and `(zone_id, recorded_at DESC)`, partitioned into `1 day` chunks via `create_hypertable(...)`.
- **Flexible metric payload:** Device metrics are stored in a `JSONB` column (`metrics`) so heterogeneous families (`storage`, `irrigation`, `soil`, `greenhouse`) share one hypertable without sparse nullable columns or schema migrations for every new sensor type.
- **Continuous Aggregate (`0003_telemetry_hourly_cagg`):** `telemetry_hourly` materializes 1-hour `time_bucket('1 hour', recorded_at)` rollups (`reading_count`, `avg_moisture_pct`, `avg_temp_c`, `avg_level_pct`, `avg_flow_l_min`, `water_dispensed_l`, `avg_power_watts`) with `timescaledb.materialized_only = false` for real-time bucket freshness and a 5-minute refresh policy.
- **Autocommit DDL blocks:** Continuous aggregate creation and policy registration run inside `with op.get_context().autocommit_block():` because PostgreSQL forbids `CREATE MATERIALIZED VIEW ... WITH DATA` or TimescaleDB continuous aggregate policy calls inside a transaction block.

## Alternatives Considered

1. **PostgreSQL + separate InfluxDB:** Adds a second database engine, Flux/InfluxQL query translation, and dual-write consistency challenges between rules/alerts and sensor streams.
2. **Plain PostgreSQL without TimescaleDB:** Lacks automatic time-based chunk partitioning, `time_bucket()` ergonomics, and incremental continuous aggregates with `materialized_only = false`.
3. **Separate typed columns per metric family:** Eliminates JSONB casting in SQL aggregates, but tightly couples the database schema to every device family and produces sparse wide rows.

## Consequences

### Positive

- One database service, one connection pool (`create_engine_and_sessionmaker`), and one Alembic migration chain cover relational and time-series data.
- `materialized_only = false` ensures `/api/v1/analytics/overview` reflects recent telemetry immediately without waiting for the 5-minute background refresh policy.
- Upsert semantics (`on_conflict_do_update` on `(device_id, recorded_at)`) make telemetry batch ingestion idempotent.

### Negative & Trade-offs

- Alembic's `alembic_version.version_num` column defaults to `VARCHAR(32)`, constraining migration revision IDs to <= 32 characters (e.g., `0003_telemetry_hourly_cagg`).
- Continuous aggregates extract typed metrics via `(metrics->>'key')::double precision`; adding a brand-new rolled-up metric to `telemetry_hourly` requires a new migration to recreate or extend the view.
- Unit tests that run with `DB_ENABLED=false` execute against in-memory data structures (`TelemetryStore.ring_buffer` and `_compute_memory_buckets`), so SQL continuous-aggregate queries must also be verified against live TimescaleDB (`smoke_check.py`).

## References

- [backend/app/db/models.py](../../backend/app/db/models.py)
- [backend/app/db/session.py](../../backend/app/db/session.py)
- [backend/alembic/versions/0001_create_telemetry_hypertable.py](../../backend/alembic/versions/0001_create_telemetry_hypertable.py)
- [backend/alembic/versions/0003_create_telemetry_hourly_cagg.py](../../backend/alembic/versions/0003_create_telemetry_hourly_cagg.py)
- [backend/app/services/analytics_service.py](../../backend/app/services/analytics_service.py)
