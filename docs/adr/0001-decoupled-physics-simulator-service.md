# ADR-0001: Decoupled Physics-Coupled Device Simulator Service

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

AgriPulse monitors physical agricultural devices (irrigation manifolds, soil probes, cisterns, grain silos, and climate-controlled greenhouses) and triggers closed-loop automation commands when conditions cross thresholds. Because real field hardware is not attached during development or portfolio demonstrations, the platform needs a realistic source of time-series telemetry that:

1. Reacts dynamically to actuator commands (for example, opening the irrigation drip valve lowers cistern reserve and increases soil moisture).
2. Supports accelerated clocks (`0.5x` to `120x`) and fault injection (`pipe_leak`, `sensor_offline`, `heatwave`, `pump_failure`, `cistern_refill`) for end-to-end verification.
3. Enforces a strict network boundary so the core platform behaves identically whether telemetry comes from simulated devices or real IoT field gateways.

## Decision

Run the physics simulator (`simulator/`) as a completely independent FastAPI service (`simulator/sim/main.py` and `simulator/sim/physics.py`) in its own Docker container on internal port `8001` (host `8011`), strictly decoupled from `backend/` (internal port `8000`, host `8010`):

- **Zero shared Python imports:** `backend/` never imports from `simulator/` and never mutates `FarmWorld` memory directly.
- **Inbound telemetry boundary:** `simulator` runs a periodic `_simulation_loop` that steps `FarmWorld` and pushes JSON telemetry batches over HTTP to `POST /api/v1/ingest/telemetry` authenticated with the `X-Device-API-Key` header.
- **Outbound command boundary:** Automated rules in `RulesEngine` and manual operator commands dispatched via `backend/` call `POST {SIMULATOR_BASE_URL}/api/v1/devices/{device_id}/commands` over `httpx.AsyncClient`.
- **RBAC-gated simulation control:** Admin simulator controls (`GET/PATCH /api/v1/sim/clock` and `POST /api/v1/sim/faults`) are exposed through backend proxy endpoints that verify `admin` privileges before forwarding requests to `simulator/`.

## Alternatives Considered

1. **In-process background task inside `backend/`:** Simpler to start with a single Python process, but it blurs the boundary between hardware state and platform persistence, risking direct Python coupling that would complicate replacing the simulator with real field gateways.
2. **Dedicated MQTT broker (Mosquitto / EMQX) in the MVP:** Realistic for low-power field telemetry, but adding an MQTT broker, topic ACLs, and an asynchronous consumer worker increases Docker Compose footprint and local troubleshooting overhead without changing the core platform contract.

## Consequences

### Positive

- The backend ingest API (`POST /api/v1/ingest/telemetry` + `X-Device-API-Key`) mirrors real HTTP/edge-gateway ingestion, allowing physical hardware or an MQTT-to-HTTP bridge to replace `simulator/` without modifying backend business logic.
- Both services maintain independent `pyproject.toml`, `uv.lock`, Dockerfiles, and `pytest` suites.
- Fault scenarios and closed-loop responses can be verified end-to-end across HTTP boundaries (`smoke_check.py`).

### Negative & Trade-offs

- HTTP JSON batch serialization adds minor network latency per tick compared to in-memory calls.
- `FarmWorld` state lives in memory inside the simulator container; restarting `simulator` resets simulated levels, valve states, and clock scale to defaults while historical telemetry remains in TimescaleDB.
- Read-only zone polygon metadata for the map is currently fetched by the frontend from `GET {NEXT_PUBLIC_SIMULATOR_URL}/api/v1/zones` (and initial device metadata from `GET /api/v1/devices` before live WebSocket frames hydrate), whereas all mutating commands and fault controls flow exclusively through `backend/`.

## References

- [AGENTS.md](../../AGENTS.md)
- [docker-compose.yml](../../docker-compose.yml)
- [simulator/sim/main.py](../../simulator/sim/main.py)
- [simulator/sim/physics.py](../../simulator/sim/physics.py)
- [backend/app/main.py](../../backend/app/main.py)
