# ADR-0009: Local-First Docker Compose Stack, Pinned Runtimes & Configurable Conflict-Free Host Ports

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Developer workstations frequently run existing local services on standard ports (`5432` for local PostgreSQL, `3000` for other frontend apps, `8000` for other APIs) as well as mismatched host runtimes (e.g., Node v18 or Python 3.15 instead of Node 22 and Python 3.12). During initial bring-up, binding TimescaleDB to host `:5432` collided with an already allocated local PostgreSQL port.

## Decision

Standardize on a one-command Docker Compose orchestration (`docker-compose.yml`) with pinned container runtimes and configurable conflict-free host port mappings:

1. **Five health-checked services:** `db` (`timescale/timescaledb:latest-pg16`), `redis` (`redis:7-alpine`), `backend` (`./backend`), `simulator` (`./simulator`), and `frontend` (`./frontend`), wired via `depends_on` health checks (`pg_isready`, `redis-cli ping`, Python `/health` probes).
2. **Standard internal container ports, conflict-free host defaults:** Containers use canonical internal ports (`db:5432`, `redis:6379`, `backend:8000`, `simulator:8001`, `frontend:3000`), while host bindings use environment-overridable defaults designed to avoid common local collisions:
   - `POSTGRES_PORT` -> `5433`
   - `REDIS_PORT` -> `6379`
   - `BACKEND_PORT` -> `8010`
   - `SIMULATOR_PORT` -> `8011`
   - `FRONTEND_PORT` -> `3001`
3. **Pinned container runtimes & packaging:**
   - Python services pin `python:3.12-slim` with `uv.lock`; `backend/pyproject.toml` explicitly sets `[tool.setuptools.packages.find] include = ["app*"]` so copying `alembic/` alongside `app/` does not trigger setuptools flat-layout multi-package errors.
   - `frontend/Dockerfile` builds Next.js `15.2.0` on `node:22-alpine` with standalone output, passing `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, and `NEXT_PUBLIC_SIMULATOR_URL` via Compose `build.args`.

## Alternatives Considered

1. **Host-native process launch without Docker:** Requires installing TimescaleDB extensions, Redis, Node 22, and Python 3.12 directly on every developer machine.
2. **Hardcoded default host ports (`3000`, `5432`, `8000`):** Immediately fails on developer machines running local Postgres or concurrent web stacks.

## Consequences

### Positive

- `docker compose up --build` starts the full closed-loop platform reproducibly regardless of host Node/Python versions.
- Host port overrides in `.env` allow running AgriPulse side-by-side with other databases or applications.

### Negative & Trade-offs

- Because Next.js inlines `NEXT_PUBLIC_*` environment variables at `next build` time, changing host `BACKEND_PORT` or `SIMULATOR_PORT` after building requires rebuilding the `frontend` image (`docker compose build frontend`).
- Redis host port defaults to `6379` (`REDIS_PORT`), so a machine with an existing local Redis must set `REDIS_PORT` in `.env`.

## References

- [docker-compose.yml](../../docker-compose.yml)
- [.env.example](../../.env.example)
- [backend/Dockerfile](../../backend/Dockerfile)
- [backend/pyproject.toml](../../backend/pyproject.toml)
- [simulator/Dockerfile](../../simulator/Dockerfile)
- [frontend/Dockerfile](../../frontend/Dockerfile)
- [AGENTS.md](../../AGENTS.md)
