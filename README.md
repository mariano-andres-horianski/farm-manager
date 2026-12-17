# AgriPulse

**AgriPulse** is an agricultural IoT device monitoring, closed-loop automation, and physics-coupled simulation platform.

## Architecture

```text
[ Next.js Frontend :3000 ] <── REST + WS ──> [ FastAPI Core Backend :8000 ] <──> [ TimescaleDB :5432 + Redis :6379 ]
                                                   │            ▲
                                    POST commands  │            │ POST telemetry batches
                                                   ▼            │
                                         [ FastAPI Device Simulator :8001 ]
                                         (Coupled Physics Loop + Fault API)
```

### Services & URLs
- **Frontend (Next.js App Router + Tailwind v4):** `http://localhost:3001` (configurable via `FRONTEND_PORT`)
- **Core Backend (FastAPI + OpenAPI Docs):** `http://localhost:8010/docs` (configurable via `BACKEND_PORT`)
- **Device Simulator (FastAPI + OpenAPI Docs):** `http://localhost:8011/docs` (configurable via `SIMULATOR_PORT`)
- **PostgreSQL + TimescaleDB:** `localhost:5433` (configurable via `POSTGRES_PORT`)
- **Redis:** `localhost:6379` (configurable via `REDIS_PORT`)

## Quickstart (Docker Compose)

1. Copy environment defaults:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Start the full stack:
   ```powershell
   docker compose up --build
   ```

## Documentation
- System architecture overview & diagrams: [ARCHITECTURE.md](./ARCHITECTURE.md)
- Architecture Decision Records (ADRs 0001–0009): [docs/adr/README.md](./docs/adr/README.md)
- IEEE 830 / ISO 29148 requirements specification: [SRS.md](./SRS.md)

## Workspace Agent Customizations
- Always-on project rules and architectural invariants: [AGENTS.md](./AGENTS.md)
- On-demand Antigravity agent skills: `.agents/skills/`
  - `iot-domain-and-physics`: Coupled physics equations, SI units, device schemas, and fault signatures
  - `api-contract-sync`: `/api/v1` REST + WebSocket contracts, RBAC, and OpenAPI-to-TypeScript generation
  - `timescaledb-migrations`: Alembic migrations, TimescaleDB hypertables, continuous aggregates, and seeding
  - `rules-engine-and-alerts`: IF-THEN automation DSL, safety interlocks, hysteresis, and alert lifecycle
  - `agritech-ui-design`: Design tokens, SSR-safe Leaflet maps, TanStack Query + WebSocket updates, and Demo Drawer UX
  - `e2e-verification-and-demo`: Smoke checks, test suites, and closed-loop portfolio demo verification
