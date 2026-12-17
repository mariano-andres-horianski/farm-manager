# ADR-0004: Closed-Loop Automation Rules, Hardcoded Safety Interlocks & Alert Lifecycle

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Closed-loop IoT actuation can damage physical equipment if naive IF-THEN rules run without safeguards. Specifically:

1. Opening an irrigation pump/valve when the main water cistern is nearly empty risks dry-running and burning out the pump.
2. Sensor jitter around a threshold or continuous polling ticks would repeatedly dispatch `open_valve` / `close_valve` commands (valve chatter).
3. Emitting a new alert row on every evaluation tick during a prolonged fault (e.g., low cistern reserve or pipe leak) would flood the operator alert queue.

## Decision

Implement deterministic rule evaluation, mandatory safety guards, cooldown suppression, and alert deduplication inside `RulesEngine` (`backend/app/services/rules_engine.py`):

- **Persisted rule catalog & idempotent seeding:** Rules live in `automation_rules` (`0002_create_rules_and_alerts`) with 5 idempotent default rules seeded on startup (`auto-irrigate-north`, `stop-irrigate-north`, `detect-pipe-leak`, `gh-heat-protect`, `cistern-low-reserve`).
- **Mandatory hardware safety interlock:** Regardless of user-defined interlock entries, `RulesEngine` enforces a hardcoded dry-run floor (`CISTERN_DRY_RUN_MIN_PCT = 15.0`) blocking `open_valve` commands targeting any `irrig-*` device when `cistern-01.metrics["level_pct"] < 15.0`, in addition to optional declarative `RuleInterlock` checks stored in JSONB.
- **Anti-chatter cooldown:** Each rule carries `cooldown_seconds` (persisted via `last_triggered_at`). Automatic evaluations skip rules inside their cooldown window; only explicit manual test calls (`POST /api/v1/rules/{rule_id}/evaluate`) pass `force=True` to bypass cooldown.
- **Alert deduplication & state lifecycle:** Alerts live in `alerts` (indexed on `(device_id, rule_id, status)`) and transition through `OPEN -> ACKNOWLEDGED -> RESOLVED`. While an active alert (`OPEN` or `ACKNOWLEDGED`) exists for a `(device_id, rule_id)` pair, repeated rule triggers update the existing alert instead of creating duplicates. Blocked interlock attempts also record `interlock_blocked = True` and broadcast real-time events.

## Alternatives Considered

1. **Rely solely on user-configured JSONB interlocks without a hardcoded floor:** Allows an operator or agronomist to accidentally delete or misconfigure the dry-run safeguard.
2. **External workflow engine (Temporal, n8n, Celery beat):** Adds operational infrastructure and latency between telemetry ingest and emergency shutoffs such as `detect-pipe-leak` (>= 80 L/min).
3. **Append-only alert log on every tick:** Simpler insert logic, but creates hundreds of duplicate alerts per fault and obscures operator triage.

## Consequences

### Positive

- Hardware protection against cistern dry-run cannot be bypassed by misconfigured UI rules.
- Pipe leak shutoff and overheat ventilation execute immediately inline during telemetry ingestion.
- Operators inspect a concise, actionable alert queue with explicit `acknowledge` notes and resolution timestamps.

### Negative & Trade-offs

- MVP rules evaluate a single source `(source_device_id, metric, operator, threshold)` condition plus interlock list; compound multi-metric boolean expressions are deferred.
- Hardcoded dry-run logic references device ID prefix `irrig-*` and `cistern-01`, so multi-site expansion will eventually require zone/site-level cistern topology links in database metadata.

## References

- [backend/app/services/rules_engine.py](../../backend/app/services/rules_engine.py)
- [backend/app/schemas/rules.py](../../backend/app/schemas/rules.py)
- [backend/alembic/versions/0002_create_rules_and_alerts.py](../../backend/alembic/versions/0002_create_rules_and_alerts.py)
- [backend/tests/test_rules.py](../../backend/tests/test_rules.py)
