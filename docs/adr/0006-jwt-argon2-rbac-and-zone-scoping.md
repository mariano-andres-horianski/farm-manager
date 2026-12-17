# ADR-0006: Single-Company JWT/Argon2 RBAC, Zone Scoping & Demo Role Switcher

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

AgriPulse serves a single agricultural enterprise whose staff have distinct operational responsibilities and safety boundaries:

- **Admin:** Full control over user listings, zones/devices, rules, alerts, reports, manual overrides, and simulator clock/fault injection.
- **Agronomist:** Cross-zone visibility, automation rule authoring, analytics/report exports, and alert triage — without direct manual pump/valve overrides or simulator fault controls.
- **Field Operator:** Assigned-zone telemetry viewing, manual field actuation, and field alert acknowledgement/resolution — isolated from unassigned zones (`utilities` cistern/silo pad).

For portfolio demonstrations, reviewers also need a frictionless way to test all three personas without manually typing credentials on every view switch.

## Decision

1. **Argon2 + HS256 JWT authentication:**
   - Persist users in PostgreSQL (`users` table via `0004_create_users_table`) with `pwdlib[argon2]` password hashes and idempotently seed 3 demo personas (`admin@agripulse.local`, `agronomist@agripulse.local`, `operator@agripulse.local`).
   - Issue stateless HS256 JWT Bearer tokens (8-hour expiry) via `PyJWT` (`AuthService` in `backend/app/services/auth_service.py`).
2. **Composable RBAC & zone-scoping dependencies:**
   - Enforce authentication and role authorization in FastAPI via `get_current_user` and `require_role(*allowed_roles)` (`backend/app/api/deps.py`).
   - Enforce zone isolation for `field_operator` via `ensure_zone_access(user, zone_id)` across `GET /api/v1/telemetry/history`, `POST /api/v1/devices/{device_id}/commands`, and alert acknowledgement/resolution, as well as filtering `/api/v1/telemetry/latest`, `/api/v1/telemetry/summary`, and `/api/v1/alerts` (`operator@agripulse.local` is scoped to `["field-north", "greenhouse-alpha"]`).
3. **Backend RBAC proxy for mutating device & simulator actions:**
   - The frontend never sends mutating device commands or simulator clock/fault mutations directly to `simulator/`. Instead, `POST /api/v1/devices/{device_id}/commands`, `GET/PATCH /api/v1/sim/clock`, and `POST /api/v1/sim/faults` pass through `backend/`, where RBAC and zone access are validated before proxying to `simulator/`.
4. **Demo Role Switcher & authenticated Blob downloads:**
   - Expose `POST /api/v1/auth/demo-login` paired with `AuthProvider` (`frontend/src/components/auth/AuthProvider.tsx`), `RoleSwitcher` in the header, and `/login`.
   - Protected CSV/PDF exports (`/api/v1/reports/export.csv`, `/api/v1/reports/export.pdf`) are fetched client-side with `Authorization: Bearer <token>` and downloaded via object-URL `Blob`s rather than unauthenticated `<a href>` links.

## Alternatives Considered

1. **Multi-tenant SaaS organizations + external IdP (Keycloak / Auth0):** Over-engineered for a single-company local-first platform and increases Compose setup overhead.
2. **Server-rendered HTTP-only cookies only:** Complicates separate client-origin (`:3001` -> `:8010`) local development and automated `curl` / `smoke_check.py` Bearer API calls.
3. **Direct browser calls to `simulator` for faults/commands:** Would completely bypass RBAC and zone isolation.

## Consequences

### Positive

- Clear, testable 401/403 enforcement across roles and zones (`backend/tests/test_auth_rbac.py`).
- Instant persona switching in live demos lets reviewers observe the UI adapt (e.g., hiding the Simulator Drawer and locking `utilities` devices when switching to `field_operator`).

### Negative & Trade-offs

- **Production hardening required:** `POST /api/v1/auth/demo-login` and `AuthProvider`'s automatic demo bootstrap must be disabled behind an environment flag before any non-demo deployment.
- **JWT secret length:** `.env.example` sets a 27-byte default `JWT_SECRET` (`dev-change-me-in-production`), which triggers `PyJWT`'s `InsecureKeyLengthWarning` (< 32 bytes for HS256); production deployments must generate a secret of at least 32 random bytes.
- Tokens are stored in browser `localStorage` (`agripulse_token`), assuming single-origin deployment hygiene and HTTPS in production.

## References

- [AGENTS.md](../../AGENTS.md)
- [backend/app/api/deps.py](../../backend/app/api/deps.py)
- [backend/app/services/auth_service.py](../../backend/app/services/auth_service.py)
- [backend/app/main.py](../../backend/app/main.py)
- [backend/alembic/versions/0004_create_users_table.py](../../backend/alembic/versions/0004_create_users_table.py)
- [backend/tests/test_auth_rbac.py](../../backend/tests/test_auth_rbac.py)
- [frontend/src/components/auth/AuthProvider.tsx](../../frontend/src/components/auth/AuthProvider.tsx)
- [frontend/src/components/layout/RoleSwitcher.tsx](../../frontend/src/components/layout/RoleSwitcher.tsx)
