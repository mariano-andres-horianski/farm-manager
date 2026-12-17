# ADR-0003: SI Unit Standardization & Relative-Anchor Time-Window Queries

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Agricultural devices span storage tanks, drip manifolds, soil probes, and greenhouses, each reporting different physical quantities. Additionally, the physics simulator allows users to accelerate time (`time_scale` up to `120x`) or pause the simulation clock (`paused = true`) while inspecting charts and analytics. Two subtle failure modes arise if units or query clocks are inconsistent:

1. Mixing unit systems (gallons vs. liters, Fahrenheit vs. Celsius) across simulator, rules engine, and storage causes silent threshold bugs and interlock failures.
2. Anchoring telemetry history or analytics queries to wall-clock `NOW()` causes blank charts or misaligned buckets whenever simulated timestamps advance hours ahead of UTC wall time or remain paused during demos.

## Decision

1. **Strict SI unit standardization at storage and wire boundaries:**
   - All telemetry produced by `simulator/`, persisted in TimescaleDB (`telemetry_readings`), evaluated by `RulesEngine`, and served via `/api/v1/*` uses standardized SI metrics (`temp_c` in Celsius, `*_pct` in percent, `volume_l` / `total_liters` in liters, `flow_l_min` in L/min, `co2_ppm` in ppm, `ec_ms_cm` in mS/cm, `ph`, `power_watts` in watts).
   - Human-readable labels, decimal precision, and display unit suffixes are isolated in `frontend/src/lib/metrics.ts`.
2. **Relative-anchor time-window queries:**
   - Telemetry history queries (`TelemetryStore.get_history` for `5m`, `15m`, `1h`, `6h`, `24h`) anchor `cutoff` to `MAX(recorded_at) - delta` for the target device instead of `datetime.now(UTC) - delta`.
   - Analytics overview queries (`AnalyticsService._query_db_buckets` for `1h`, `6h`, `24h`, `7d`) anchor `cutoff` to `MAX(bucket) - delta` from `telemetry_hourly` (with equivalent latest-timestamp anchoring in the in-memory fallback `_compute_memory_buckets`).

## Alternatives Considered

1. **Anchor history and analytics windows to wall-clock `NOW()`:** Matches real-time production clocks only when `time_scale == 1.0`, but fails during `10x`–`120x` accelerated demonstrations (future simulated timestamps exceed `NOW()`) and produces empty trailing windows when paused.
2. **Store explicit `{value, unit}` objects per metric:** Increases JSONB payload size and complicates continuous-aggregate SQL expressions.

## Consequences

### Positive

- Coupled physics calculations, safety interlocks, rule thresholds, and analytical rollups operate on uniform SI scalars without runtime unit conversion bugs.
- Switching simulation speed to `60x` or pausing the simulator immediately populates meaningful 1-hour, 6-hour, and 24-hour rollups for dashboards and PDF/CSV reports.

### Negative & Trade-offs

- If a sensor goes offline for hours while other devices remain active, `get_history` returns points relative to that sensor's last recorded sample rather than an empty slice relative to wall-clock time; UI views therefore rely on `status` and `recorded_at` indicators to distinguish offline devices.
- Future support for user-selectable Imperial/Fahrenheit preferences must be implemented purely as a frontend presentation transform over SI API payloads.

## References

- [AGENTS.md](../../AGENTS.md)
- [.agents/skills/iot-domain-and-physics/references/device-catalog.md](../../.agents/skills/iot-domain-and-physics/references/device-catalog.md)
- [backend/app/services/telemetry_store.py](../../backend/app/services/telemetry_store.py)
- [backend/app/services/analytics_service.py](../../backend/app/services/analytics_service.py)
- [frontend/src/lib/metrics.ts](../../frontend/src/lib/metrics.ts)
