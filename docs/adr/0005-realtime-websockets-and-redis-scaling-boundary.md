# ADR-0005: WebSocket Event Envelopes & Redis Horizontal Scaling Boundary

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The AgriPulse dashboard (`/`, `/map`, `/telemetry`, `/rules`) must display live sensor updates, command execution status, and alert transitions with minimal latency, without forcing every browser view to aggressively poll REST endpoints. At the same time, the deployment topology should establish a clear path from single-process MVP execution to multi-worker horizontal scaling.

## Decision

1. **Standardized WebSocket push channel (`WS /ws/telemetry`):**
   - `TelemetryWebSocketManager` (`backend/app/services/ws_manager.py`) accepts browser connections, immediately sends an initial `telemetry.update` snapshot from `TelemetryStore.latest`, and broadcasts typed JSON envelopes `{ type, timestamp, payload }` for:
     - `telemetry.update`
     - `command.status`
     - `alert.triggered`
     - `alert.updated`
   - Frontend clients consume this stream via the shared `useTelemetryStream` hook (`frontend/src/hooks/useTelemetryStream.ts`) with exponential reconnect backoff and fallback compatibility with REST snapshots.
2. **Redis 7 provisioned as the multi-worker scaling boundary:**
   - `docker-compose.yml` provisions and health-checks `redis:7-alpine` (`redis://redis:6379/0`) and `backend/pyproject.toml` includes `redis>=5.2.0`.
   - **Current MVP boundary:** Today's single-worker backend holds `active_connections` (`TelemetryWebSocketManager`), latest-reading shadows (`TelemetryStore.latest` + 600-point `ring_buffer`), and runtime cooldown lookups in-process, backed by PostgreSQL/TimescaleDB (`telemetry_readings`, `automation_rules.last_triggered_at`, `alerts`, `users`) for durability across restarts.
   - **Scaling upgrade path:** When scaling `backend` beyond 1 Uvicorn worker/replica, Redis serves as the pub/sub backplane for WebSocket fan-out, shared device-shadow hash cache, and atomic distributed rule-cooldown keys without changing WebSocket payload contracts or frontend code.

## Alternatives Considered

1. **High-frequency REST polling only (e.g., 1s intervals):** Simpler state management, but multiplies database/API request load and introduces visual lag during closed-loop leak or interlock demos.
2. **Server-Sent Events (SSE):** Works well for unidirectional streams, though WebSockets provide clean native reconnection/bidirectional keepalive semantics across proxies and match common IoT dashboard tooling.
3. **Wiring Redis Pub/Sub immediately in single-worker MVP:** Adds distributed-lock and pub/sub failure modes before multiple backend replicas exist.

## Consequences

### Positive

- Single-worker MVP runs with zero extra serialization hops while delivering sub-second UI updates.
- Redis container lifecycle, networking, and client dependency are already integrated in Docker Compose for seamless multi-worker adoption.

### Negative & Trade-offs

- **Single-worker constraint today:** Running `--workers > 1` on Uvicorn without first wiring Redis Pub/Sub would split WebSocket clients across isolated in-memory `TelemetryWebSocketManager` sets.
- **MVP security note:** `WS /ws/telemetry` currently broadcasts farm-wide envelopes without verifying a JWT handshake or filtering readings by `field_operator.assigned_zones`. Restricting WebSocket streams by user role/zone is a required production-hardening step alongside Redis Pub/Sub.

## References

- [docker-compose.yml](../../docker-compose.yml)
- [backend/app/main.py](../../backend/app/main.py)
- [backend/app/services/ws_manager.py](../../backend/app/services/ws_manager.py)
- [backend/app/services/telemetry_store.py](../../backend/app/services/telemetry_store.py)
- [frontend/src/hooks/useTelemetryStream.ts](../../frontend/src/hooks/useTelemetryStream.ts)
