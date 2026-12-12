---
name: timescaledb-migrations
description: >-
  Use when modifying SQLAlchemy models, creating Alembic migrations, configuring
  TimescaleDB hypertables or continuous aggregates, or updating idempotent seed data.
---

# TimescaleDB Migrations & Seeding

## Alembic Async Workflow (`backend/`)
1. Generate a new migration after editing SQLAlchemy models:
   ```powershell
   uv run --python 3.12 alembic revision --autogenerate -m "describe_change"
   ```
2. Inspect the generated revision before committing—verify hypertable SQL and TimescaleDB policies are preserved.
3. Apply migrations:
   ```powershell
   uv run --python 3.12 alembic upgrade head
   ```

## TimescaleDB Rules
1. **Composite Primary Keys:** Any hypertable partitioned by `recorded_at` MUST include `recorded_at` in its primary key or unique constraints (e.g., `PRIMARY KEY (device_id, recorded_at)`).
2. **Hypertable Creation:** Create hypertables inside the migration immediately after `op.create_table`:
   ```sql
   SELECT create_hypertable('telemetry_readings', 'recorded_at', if_not_exists => TRUE);
   ```
3. **Chunk Intervals & Retention:** Use `chunk_time_interval => INTERVAL '1 day'` for 2-second simulated telemetry.
4. **Continuous Aggregates:** Define materialized hourly/daily rollups (`telemetry_hourly`) for water volume (`flow_l_min`, `total_liters`) and energy usage (`power_watts`) so historical analytics and CSV/PDF reports remain fast.

## Idempotent Seeding (`seed.py`)
- Seeding MUST be safe to re-run on every `docker compose up` (`INSERT ... ON CONFLICT DO NOTHING` or lookup-before-create).
- Seeded demo accounts (1 per role):
  - `admin@agripulse.local` (`admin`)
  - `agronomist@agripulse.local` (`agronomist`)
  - `operator@agripulse.local` (`field_operator`, assigned to `field-north` & `greenhouse-alpha`)
- Seed initial sites, zones, 5 core devices matching `simulator/`, and baseline automation rules.
