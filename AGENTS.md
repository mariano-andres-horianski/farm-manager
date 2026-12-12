# AgriPulse Workspace Rules (`AGENTS.md`)

AgriPulse is a monorepo for an agricultural IoT device monitoring, closed-loop automation, and physics-coupled simulation platform.

## Monorepo Layout & Service Ports
- `backend/` — FastAPI Core Platform API, RBAC, TimescaleDB persistence, Redis pub/sub, automation rules engine (host `:8010`, container `:8000`)
- `simulator/` — Standalone FastAPI physics-coupled device fleet simulator & fault injection API (host `:8011`, container `:8001`)
- `frontend/` — Next.js App Router + TypeScript + Tailwind CSS v4 dashboard, Leaflet map & demo simulator drawer (host `:3001`, container `:3000`)
- `db` — PostgreSQL 16 + TimescaleDB (host `:5433`, container `:5432`)
- `redis` — Redis 7 (host `:6379`, container `:6379`)
- `.agents/skills/` — On-demand Antigravity workspace skills

## Hard Architectural Invariants
1. **Strict Service Decoupling:** `backend/` and `simulator/` are independent services. `backend/` MUST NEVER import Python modules from `simulator/` or mutate physics state directly.
   - All actuator commands flow from `backend/` to `POST {SIMULATOR_BASE_URL}/api/v1/devices/{id}/commands`.
   - All simulated telemetry enters `backend/` via `POST /api/v1/ingest/telemetry` authenticated with the `X-Device-API-Key` header.
2. **SI Unit Standardization:** Store and transmit all telemetry values in SI units (`celsius`, `percent`, `liters`, `l_per_min`, `ppm`, `ms_per_cm`, `ph`, `watts`). Convert units only in the frontend display layer if needed.
3. **Automation Safety Interlocks & Cooldowns:** Rules MUST enforce hardware safety guards (e.g., never start an irrigation pump when linked cistern `level_pct < 15.0`) and cooldown timers to prevent rapid valve chatter.
4. **API Contract Sync:** Frontend TypeScript API types (`frontend/src/types/api.d.ts`) must remain synchronized with FastAPI's `/openapi.json` schema.

## RBAC Matrix (Single Company)
- `admin`: Full access — user management, sites/zones/devices, automation rules, alerts, reports, and simulator fault/clock controls.
- `agronomist`: View all zones, telemetry, and analytics; manage automation rules; export CSV/PDF reports; acknowledge/resolve alerts.
- `field_operator`: View assigned zones; send manual device override commands; acknowledge/resolve field alerts.

## Canonical Commands
- Validate Compose stack: `docker compose config --quiet`
- Run full local stack: `docker compose up --build`
- Python tests & lint (`backend/` or `simulator/`):
  - `uv sync --python 3.12 --extra dev`
  - `uv run --python 3.12 pytest -v`
  - `uv run --python 3.12 ruff check .`
- Frontend typecheck & lint (run inside Docker `node:22-alpine` when host Node < 20):
  - `npm run typecheck` and `npm run lint`

## Workspace Skills Index (`.agents/skills/`)
- `iot-domain-and-physics` — Device families, SI units, physics coupling equations, and fault injection.
- `api-contract-sync` — FastAPI `/api/v1` endpoints, `require_role`, WebSocket envelopes, OpenAPI TS generation.
- `timescaledb-migrations` — Alembic async migrations, hypertables, continuous aggregates, idempotent `seed.py`.
- `rules-engine-and-alerts` — Rule DSL, cistern dry-run interlocks, cooldowns, alert deduplication & lifecycle.
- `agritech-ui-design` — Status tokens, tabular-nums, SSR-safe Leaflet, TanStack Query + WS, Demo Role/Simulator UI.
- `e2e-verification-and-demo` — Compose boot checks, `smoke_check.py`, and closed-loop E2E demo scenarios.
