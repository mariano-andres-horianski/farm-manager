---
name: rules-engine-and-alerts
description: >-
  Use when implementing or debugging IF-THEN automation rules, hardware safety
  interlocks, hysteresis/cooldown timers, or alert deduplication and lifecycle.
---

# Automation Rules Engine & Alert Lifecycle

## Rule DSL Schema
Each rule evaluates incoming telemetry metrics and triggers either an alert, a device command, or both:
```json
{
  "id": "auto-irrigate-north",
  "source_device_id": "soil-north-01",
  "metric": "moisture_pct",
  "operator": "<",
  "threshold": 28.0,
  "target_device_id": "irrig-north-01",
  "action": "open_valve",
  "cooldown_seconds": 300,
  "interlocks": [
    { "device_id": "cistern-01", "metric": "level_pct", "operator": ">=", "threshold": 15.0 }
  ]
}
```

## Mandatory Safety & Stability Invariants
1. **Cistern Dry-Run Interlock:** NEVER dispatch `open_valve` or start a pump when the linked cistern `level_pct < 15.0`. Raise a `CRITICAL` interlock-blocked alert instead.
2. **Hysteresis & Cooldowns:** Track last execution timestamp per rule in Redis (`rule:cooldown:{rule_id}` with TTL `cooldown_seconds`) so noisy sensors do not toggle valves repeatedly.
3. **Alert Deduplication:** Key active alerts by `(device_id, rule_id)`. Do not create duplicate `OPEN` alerts if an `OPEN` or `ACKNOWLEDGED` alert for the same key already exists.
4. **Alert Lifecycle:** `OPEN` → `ACKNOWLEDGED` (operator/agronomist + note) → `RESOLVED` (manual resolution or auto-resolve when condition clears with hysteresis).

## Verification
1. Lower `soil-north-01` moisture below `28%` (or accelerate sim clock) with `cistern-01` >= `15%`: verify `irrig-north-01` receives `open_valve` (`ACKED`).
2. Lower `cistern-01` below `15%`: verify pump/valve start is blocked and a `CRITICAL` alert is triggered.
3. Inject `pipe_leak`: verify high flow + flat moisture triggers leak alert within one evaluation cycle.
