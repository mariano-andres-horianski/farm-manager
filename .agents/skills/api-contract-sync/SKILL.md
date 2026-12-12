---
name: api-contract-sync
description: >-
  Use when adding or modifying FastAPI REST endpoints, Pydantic schemas, RBAC
  role dependencies, WebSocket event payloads, or regenerating frontend TypeScript
  API types in backend/ or frontend/.
---

# API Contract Sync & RBAC

## REST & Dependency Conventions (`backend/`)
1. Version all public endpoints under `/api/v1` (except `GET /health` and `WS /ws/telemetry`).
2. Use async SQLAlchemy session dependencies (`AsyncSession`) and Pydantic v2 models with explicit `model_config = ConfigDict(from_attributes=True)`.
3. Enforce RBAC via a reusable FastAPI dependency:
   - `require_role("admin")`, `require_role("admin", "agronomist")`, etc.
   - Check zone assignments for `field_operator` before dispatching device commands or mutating zone alerts.
4. Device ingest (`POST /api/v1/ingest/telemetry`) MUST require the `X-Device-API-Key` header matching `settings.ingest_api_key` (`401` on missing/invalid key).

## Standard WebSocket Envelope (`/ws/telemetry`)
Every message broadcast over WebSockets MUST conform to:
```json
{
  "type": "telemetry.update | alert.triggered | command.status | sim.clock",
  "timestamp": "2026-12-09T16:00:00Z",
  "payload": {}
}
```

## Syncing Frontend TypeScript Types
Whenever `backend/app/schemas/` or route signatures change:
1. Ensure backend is running (or dump OpenAPI JSON from `app.openapi()`):
   ```powershell
   uv run --python 3.12 python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > ../frontend/openapi.json
   ```
2. Regenerate TypeScript types inside the `frontend` container (Node 22+):
   ```powershell
   docker compose run --rm frontend npx openapi-typescript openapi.json -o src/types/api.d.ts
   ```
3. Run `npm run typecheck` in the `frontend` container and `uv run --python 3.12 pytest -v` in `backend/`.
