# AgriPulse Architecture

**AgriPulse** is an agricultural IoT device monitoring, closed-loop automation, analytics, and physics-coupled simulation platform packaged as a local-first five-container stack.

For formal requirements see [SRS.md](./SRS.md), and for individual design rationales see [docs/adr/README.md](./docs/adr/README.md).

---

## 1. Design Principles & Hard Architectural Invariants

As enforced across the codebase and [AGENTS.md](./AGENTS.md):

1. **Strict Service Decoupling (`backend/` vs. `simulator/`):** `backend/` never imports Python modules from `simulator/` and never mutates simulated physics state directly. Telemetry arrives via `POST /api/v1/ingest/telemetry` authenticated with `X-Device-API-Key`, while actuator commands and simulator controls flow outbound from `backend/` over HTTP to `SIMULATOR_BASE_URL`.
2. **SI Unit Standardization:** All stored and transmitted telemetry uses SI units (`celsius`, `percent`, `liters`, `l_per_min`, `ppm`, `ms_per_cm`, `ph`, `watts`). Formatting and labels reside exclusively in [frontend/src/lib/metrics.ts](./frontend/src/lib/metrics.ts).
3. **Hardware Safety Interlocks & Cooldowns:** `RulesEngine` enforces a mandatory cistern dry-run floor (`level_pct >= 15.0`) before allowing `open_valve` commands on irrigation manifolds, combined with per-rule cooldown timers and `(device_id, rule_id)` alert deduplication.
4. **Relative-Anchor Time Windows:** History and analytics queries anchor lookback windows to the latest persisted timestamp (`MAX(recorded_at)` / `MAX(bucket)`) rather than wall-clock `NOW()`, keeping charts and reports consistent when the simulation clock runs at `0.5x`–`120x` or pauses.
5. **Single-Company RBAC Proxy:** All mutating actions (`devices/*/commands`, `rules`, `alerts`, `sim/clock`, `sim/faults`) and protected data exports (`analytics`, `reports/export.{csv,pdf}`) enforce Argon2 + HS256 JWT authentication, role permissions, and zone scoping in [backend/app/api/deps.py](./backend/app/api/deps.py).

---

## 2. System Context & Container Topology

```mermaid
flowchart LR
    User["Operator / Agronomist / Admin Browser"] -->|"REST + JWT Bearer / Static UI (:3001)"| FE["Frontend (Next.js 15 Standalone :3000)"]
    User -->|"REST JSON + Blob Export + WS (:8010)"| BE["Core Backend API (FastAPI + Uvicorn :8000)"]
    User -.->|"Read-Only Map Geometry / Devices (:8011)"| SIM["Device Simulator (FastAPI FarmWorld :8001)"]

    SIM -->|"POST /api/v1/ingest/telemetry (X-Device-API-Key)"| BE
    BE -->|"HTTP Command & Fault Proxy (httpx)"| SIM

    BE -->|"SQLAlchemy Async + asyncpg (:5432)"| DB["TimescaleDB (PostgreSQL 16 :5432)"]
    BE -.->|"Provisioned Scaling Boundary (:6379)"| REDIS["Redis 7 Alpine (:6379)"]
```

### Container Services & Port Mapping

Defined in [docker-compose.yml](./docker-compose.yml):

| Service | Image / Build Context | Container Port | Default Host Port | Override Env Var | Health Check | Primary Responsibility |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `db` | `timescale/timescaledb:latest-pg16` | `5432` | `5433` | `POSTGRES_PORT` | `pg_isready` | Relational tables (`users`, `automation_rules`, `alerts`), hypertable (`telemetry_readings`), continuous aggregate (`telemetry_hourly`) |
| `redis` | `redis:7-alpine` | `6379` | `6379` | `REDIS_PORT` | `redis-cli ping` | Provisioned pub/sub & distributed cache boundary for multi-worker scaling |
| `backend` | `./backend` (`python:3.12-slim`) | `8000` | `8010` | `BACKEND_PORT` | `GET /health` | Auth/RBAC, telemetry ingest, WebSocket broadcast, `RulesEngine`, analytics, CSV/PDF reports, simulator proxy |
| `simulator` | `./simulator` (`python:3.12-slim`) | `8001` | `8011` | `SIMULATOR_PORT` | `GET /health` | Coupled agricultural physics engine (`FarmWorld`), clock scaling, fault injection, telemetry push loop |
| `frontend` | `./frontend` (`node:22-alpine`) | `3000` | `3001` | `FRONTEND_PORT` | Depends on backend & simulator | Next.js App Router dashboards, Leaflet farm map, Recharts telemetry/analytics, Role Switcher, Demo Drawer |

> On container startup, [backend/Dockerfile](./backend/Dockerfile) executes `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000`, ensuring schema migrations and TimescaleDB DDL are applied before serving traffic.

---

## 3. Runtime Data Flows

### Flow A: Closed-Loop Telemetry Ingestion, WebSocket Streaming & Rule Actuation

```mermaid
sequenceDiagram
    participant SIM as Simulator (FarmWorld Loop)
    participant BE as Core Backend (FastAPI)
    participant DB as TimescaleDB (PostgreSQL 16)
    participant WS as Browser Client (WS /ws/telemetry)

    loop Every tick_interval_seconds
        SIM->>SIM: world.step(dt_seconds * time_scale)
        SIM->>BE: POST /api/v1/ingest/telemetry (X-Device-API-Key)
        BE->>DB: Upsert TelemetryReadingRow batch
        BE->>BE: Update store.latest & 600-pt ring_buffer
        BE-->>WS: Envelope "telemetry.update"
        BE->>BE: RulesEngine.evaluate_batch() (interlocks + cooldown)
        alt Threshold triggered and cistern_level >= 15%
            BE->>SIM: POST /api/v1/devices/{id}/commands
            SIM-->>BE: CommandResponse (accepted)
            BE->>DB: Update automation_rules & deduplicated alerts
            BE-->>WS: Envelopes "command.status" & "alert.triggered"
        else Interlock blocked (e.g. cistern_level < 15%)
            BE->>DB: Record alert with interlock_blocked = true
            BE-->>WS: Envelopes "command.status" (blocked) & "alert.triggered"
        end
    end
```

### Flow B: Authenticated Operator Command & Admin Simulator Proxy

```mermaid
sequenceDiagram
    participant UI as Browser UI (Bearer JWT)
    participant BE as Core Backend (Deps + RBAC)
    participant SIM as Device Simulator

    UI->>BE: POST /api/v1/devices/{id}/commands
    BE->>BE: get_current_user() -> Verify HS256 JWT
    BE->>BE: require_role("admin", "field_operator")
    BE->>BE: ensure_zone_access(user, device_zone)
    BE->>SIM: POST /api/v1/devices/{id}/commands
    SIM-->>BE: CommandResponse
    BE-->>UI: DeviceCommandResult + WS "command.status"

    UI->>BE: POST /api/v1/sim/faults (Admin Drawer)
    BE->>BE: require_role("admin")
    BE->>SIM: POST /api/v1/sim/faults
    SIM-->>BE: FaultResponse
    BE-->>UI: JSON FaultResponse
```

---

## 4. Backend Architecture (`backend/`)

The Core Platform API runs on FastAPI (`app/main.py`) with async SQLAlchemy 2.0 (`asyncpg`) and Pydantic v2 schemas.

### Module Structure

- [backend/app/config.py](./backend/app/config.py) — Pydantic `Settings` (`DATABASE_URL`, `DB_ENABLED`, `REDIS_URL`, `SIMULATOR_BASE_URL`, `INGEST_API_KEY`, `JWT_SECRET`, `CORS_ORIGINS`).
- [backend/app/db/session.py](./backend/app/db/session.py) & [backend/app/db/models.py](./backend/app/db/models.py) — Async PostgreSQL engine/session factory and ORM models (`TelemetryReadingRow`, `AutomationRuleRow`, `AlertRow`, `UserRow`).
- [backend/app/api/deps.py](./backend/app/api/deps.py) — Composable FastAPI security dependencies (`get_current_user`, `require_role`, `ensure_zone_access`).
- [backend/app/schemas/](./backend/app/schemas) — Domain contracts for `auth.py`, `telemetry.py`, `rules.py`, and `analytics.py`.
- [backend/app/services/telemetry_store.py](./backend/app/services/telemetry_store.py) — `TelemetryStore` for DB upserts (`on_conflict_do_update` on `(device_id, recorded_at)`), startup hydration (`hydrate_from_db()`), in-memory `latest` shadows, 600-point per-device `ring_buffer`, and relative-anchor history/summary queries.
- [backend/app/services/ws_manager.py](./backend/app/services/ws_manager.py) — `TelemetryWebSocketManager` managing active WebSocket sessions and broadcasting standardized envelopes (`telemetry.update`, `command.status`, `alert.triggered`, `alert.updated`).
- [backend/app/services/rules_engine.py](./backend/app/services/rules_engine.py) — `RulesEngine` with idempotent rule seeding (5 default rules), numeric comparator (`<`, `<=`, `>`, `>=`, `==`), hardcoded cistern dry-run interlock (`CISTERN_DRY_RUN_MIN_PCT = 15.0`), per-rule cooldown timers, `(device_id, rule_id)` alert deduplication, and `OPEN -> ACKNOWLEDGED -> RESOLVED` transitions.
- [backend/app/services/analytics_service.py](./backend/app/services/analytics_service.py) — `AnalyticsService` querying `telemetry_hourly` continuous aggregates (with in-memory fallback when `DB_ENABLED=false`) and generating CSV and `fpdf2` PDF executive reports.
- [backend/app/services/auth_service.py](./backend/app/services/auth_service.py) — `AuthService` managing Argon2 password hashing (`pwdlib[argon2]`), 8-hour HS256 JWT tokens (`PyJWT`), and idempotent seeding of 3 demo personas.

### Lifespan Startup Sequence

On FastAPI boot (`lifespan` in [backend/app/main.py](./backend/app/main.py)):

1. Initialize async SQLAlchemy engine/sessionmaker when `DB_ENABLED=true`.
2. Call `store.hydrate_from_db()` to warm `store.latest` from the most recent reading per device in `telemetry_readings`.
3. Call `rules_engine.initialize()` to load rules/alerts and idempotently seed `DEFAULT_SEED_RULES` (`auto-irrigate-north`, `stop-irrigate-north`, `detect-pipe-leak`, `gh-heat-protect`, `cistern-low-reserve`).
4. Call `auth_service.initialize()` to load users and idempotently seed the 3 demo personas (`admin@agripulse.local`, `agronomist@agripulse.local`, `operator@agripulse.local`).

### Backend API Surface

| Method & Path | Auth / RBAC Requirement | Handler / Purpose |
| :--- | :--- | :--- |
| `GET /health` | Public | Container liveness check |
| `POST /api/v1/auth/login` | Public | Verify Argon2 password, issue HS256 JWT |
| `POST /api/v1/auth/demo-login` | Public (Demo) | Issue JWT for selected demo persona (`admin`, `agronomist`, `field_operator`) |
| `GET /api/v1/auth/me` | Authenticated User | Return active `UserProfile` |
| `GET /api/v1/users` | `admin` | List persisted company user profiles |
| `POST /api/v1/ingest/telemetry` | `X-Device-API-Key` | Persist reading batch, broadcast WS update, trigger `RulesEngine` |
| `GET /api/v1/telemetry/latest` | Authenticated (zone-filtered for `field_operator`) | Return latest reading per visible device |
| `GET /api/v1/telemetry/history` | Authenticated + `ensure_zone_access` | Return device history (`5m`, `15m`, `1h`, `6h`, `24h`) anchored to `MAX(recorded_at)` |
| `GET /api/v1/telemetry/summary` | Authenticated (zone-filtered for `field_operator`) | Aggregate live device counts and latest readings |
| `POST /api/v1/devices/{device_id}/commands` | `admin`, `field_operator` (+ `ensure_zone_access`) | Forward actuator command to simulator and broadcast `command.status` |
| `GET /api/v1/rules` | Authenticated User | List configured automation rules |
| `POST /api/v1/rules` | `admin`, `agronomist` | Create new automation rule |
| `PATCH /api/v1/rules/{rule_id}` | `admin`, `agronomist` | Enable/disable or update rule threshold/cooldown |
| `DELETE /api/v1/rules/{rule_id}` | `admin`, `agronomist` | Delete automation rule |
| `POST /api/v1/rules/{rule_id}/evaluate` | `admin`, `agronomist` | Force immediate single-rule evaluation (`force=True` bypasses cooldown) |
| `GET /api/v1/alerts` | Authenticated (zone-filtered for `field_operator`) | List alerts filtered by `status` / `severity` |
| `POST /api/v1/alerts/{alert_id}/acknowledge` | `admin`, `agronomist`, `field_operator` (+ `ensure_zone_access`) | Transition alert to `ACKNOWLEDGED` with optional note |
| `POST /api/v1/alerts/{alert_id}/resolve` | `admin`, `agronomist`, `field_operator` (+ `ensure_zone_access`) | Transition alert to `RESOLVED` with optional note |
| `GET /api/v1/analytics/overview` | `admin`, `agronomist` | Zone comparison & hourly buckets (`1h`, `6h`, `24h`, `7d`) |
| `GET /api/v1/reports/export.csv` | `admin`, `agronomist` | Download CSV summary report for selected range |
| `GET /api/v1/reports/export.pdf` | `admin`, `agronomist` | Download pure-Python `fpdf2` executive summary PDF |
| `GET /api/v1/sim/clock` | `admin` | Proxy simulator clock state |
| `PATCH /api/v1/sim/clock` | `admin` | Update simulator `paused` or `time_scale` (`0.5`–`120.0`) |
| `POST /api/v1/sim/faults` | `admin` | Inject or clear fault scenarios on simulator |
| `WS /ws/telemetry` | Open (MVP) | Initial `telemetry.update` snapshot + live event envelopes |

---

## 5. Physics-Coupled Device Simulator Architecture (`simulator/`)

The simulator ([simulator/sim/main.py](./simulator/sim/main.py) and [simulator/sim/physics.py](./simulator/sim/physics.py)) maintains an in-memory `FarmWorld` stepped periodically by `_simulation_loop` (`tick_interval_seconds`, scaled by `time_scale`).

### Farm Zones & Coupled Device Fleet

Coordinates represent realistic agricultural parcels near Pergamino, Buenos Aires (`-33.8900, -60.5705`):

| Device ID | Family | Zone ID | Initial Coordinates | SI Telemetry Metrics | Actuators & Coupled Physics |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `cistern-01` | `storage` | `utilities` | `-33.8912, -60.5728` | `level_pct`, `volume_l` | `20,000 L` capacity (`78%` / `15,600 L` initial); drains when `irrig-north-01` pumps water |
| `silo-01` | `storage` | `utilities` | `-33.8917, -60.5719` | `fill_pct`, `temp_c`, `humidity_pct` | Grain storage conditions coupled with ambient temperature/humidity |
| `irrig-north-01` | `irrigation` | `field-north` | `-33.8891, -60.5712` | `flow_l_min`, `total_liters`, `power_watts` | `valve_state` (`OPEN`/`CLOSED`), `pump_active`; draws `45 L/min` (`85 L/min` during `pipe_leak`) at `1450 W` |
| `soil-north-01` | `soil` | `field-north` | `-33.8888, -60.5694` | `moisture_pct`, `temp_c`, `ph`, `ec_ms_cm` | Gains `+0.35%/min` during non-leaking irrigation; loses `0.02%/min` base evaporation |
| `gh-alpha-01` | `greenhouse` | `greenhouse-alpha` | `-33.8914, -60.5693` | `temp_c`, `humidity_pct`, `co2_ppm` | `heater_on`, `vent_open`, `co2_injector_on`; exchanges heat/humidity with diurnal outdoor curve |

### Clock Scaling & Fault Injection

- **Clock Scaling:** `time_scale` advances `FarmWorld.sim_time` at `0.5x`–`120x` real time (or freezes when `paused=true`) so multi-hour drying/irrigation cycles can be verified in seconds.
- **Fault Scenarios (`FaultType`):** `pipe_leak` (jumps drip flow to `85 L/min` while halting soil moisture gain), `sensor_offline` (marks device `offline` and omits readings from batches), `heatwave` (`+12 °C` ambient spike), `pump_failure` (marks `irrig-north-01` `fault` and stops flow), and `cistern_refill` (restores reserve).

### Simulator Endpoints

| Method & Path | Consumer | Purpose |
| :--- | :--- | :--- |
| `GET /health` | Docker healthcheck | Simulator liveness probe |
| `GET /api/v1/zones` | Frontend (`/map`) | List farm zone names, types, polygons, and center coordinates |
| `GET /api/v1/devices` | Frontend (`/`, `/map`), smoke checks | List current in-memory `DeviceState` snapshots |
| `GET /api/v1/devices/{device_id}/state` | Diagnostics / API | Retrieve single device physical state and actuators |
| `POST /api/v1/devices/{device_id}/commands` | Backend (`RulesEngine` & proxy) | Apply actuator command (`open_valve`, `close_valve`, `set_heater`, `set_vent`, `set_co2_injector`) |
| `GET /api/v1/sim/clock` | Backend admin proxy | Inspect `sim_time`, `paused`, `time_scale`, and active faults |
| `PATCH /api/v1/sim/clock` | Backend admin proxy | Pause/resume simulation or adjust `time_scale` |
| `POST /api/v1/sim/faults` | Backend admin proxy | Inject or clear fault scenarios |

---

## 6. Frontend Architecture (`frontend/`)

Built with **Next.js `15.2.0` (App Router, `output: "standalone"`)**, **React `19.0.0`**, **Tailwind CSS v4**, **Recharts `2.15.0`**, **Leaflet `1.9.4` / `react-leaflet` `5.0.0`**, **TanStack Query `5.62.0`**, **Zustand `5.0.2`**, and **Lucide React** ([frontend/package.json](./frontend/package.json)).

### App Router Pages & Component Modules

| Route | Page File | Primary Components | Key Capabilities |
| :--- | :--- | :--- | :--- |
| `/` | [frontend/src/app/page.tsx](./frontend/src/app/page.tsx) | `FarmOverviewDashboard`, `OverviewBanner`, `DeviceTelemetryGrid`, `DeviceCard` | Live fleet overview cards, SI metric readouts, quick status summary |
| `/map` | [frontend/src/app/map/page.tsx](./frontend/src/app/map/page.tsx) | `FarmMapView`, `FarmMapCanvas` (`ssr: false`), `FarmMapInspector`, `DeviceQuickControls` | Leaflet polygons/pipes/markers, 3 base layers (`Satellite`, `OpenStreetMap`, `Offline Blueprint`), zone/device inspector |
| `/telemetry` | [frontend/src/app/telemetry/page.tsx](./frontend/src/app/telemetry/page.tsx) | `TelemetryDashboardView`, `TelemetryKpiBar`, `TelemetryTimeSeriesChart`, `TelemetryDeviceTable` | Recharts `AreaChart` time-series with window selector (`5m`–`24h`) + WebSocket updates |
| `/rules` | [frontend/src/app/rules/page.tsx](./frontend/src/app/rules/page.tsx) | `RulesAndAlertsView`, `RuleBuilderForm`, `RuleListPanel`, `AlertCenterPanel` | Rule CRUD, dry-run interlock badge, manual evaluate, alert acknowledge/resolve, live command feed |
| `/analytics` | [frontend/src/app/analytics/page.tsx](./frontend/src/app/analytics/page.tsx) | `AnalyticsDashboardView`, `AnalyticsKpiCards`, `ResourceUsageChart`, `ZoneComparisonTable` | Hourly rollup `BarChart`, zone comparison metrics, Bearer-authenticated CSV/PDF Blob exports |
| `/login` | [frontend/src/app/login/page.tsx](./frontend/src/app/login/page.tsx) | `LoginView` | Credential login + quick-fill demo persona buttons |

### Cross-Cutting Frontend Patterns

- **Auth & Role Switching ([AuthProvider.tsx](./frontend/src/components/auth/AuthProvider.tsx), `RoleSwitcher.tsx`):** Bootstraps a demo session (`agripulse_token` in `localStorage`) and exposes a persistent header switcher so reviewers can toggle between `admin`, `agronomist`, and `field_operator` in real time.
- **WebSocket Sync ([useTelemetryStream.ts](./frontend/src/hooks/useTelemetryStream.ts)):** Subscribes to `NEXT_PUBLIC_WS_URL` (`ws://localhost:8010/ws/telemetry`), updates client state on `telemetry.update`, `command.status`, `alert.triggered`, and `alert.updated`, and reconnects cleanly on transient drops.
- **Portal Stacking for Simulator Drawer ([SimulatorDrawer.tsx](./frontend/src/components/simulator/SimulatorDrawer.tsx)):** Admin-only drawer rendered via `createPortal(..., document.body)` (`z-[999]` / `z-[1000]`) so it reliably overlays sticky `backdrop-blur` headers and Leaflet's `z-400` map panes.

---

## 7. Persistence & Data Model

```mermaid
erDiagram
    telemetry_readings {
        string device_id PK
        timestamptz recorded_at PK
        string family
        string zone_id
        string status
        jsonb metrics
    }

    telemetry_hourly {
        timestamptz bucket
        string device_id
        string family
        string zone_id
        bigint reading_count
        double avg_moisture_pct
        double avg_temp_c
        double avg_level_pct
        double avg_flow_l_min
        double water_dispensed_l
        double avg_power_watts
    }

    automation_rules {
        string id PK
        string name
        string description
        boolean enabled
        string source_device_id
        string metric
        string operator
        float threshold
        string target_device_id
        string action
        jsonb action_value
        int cooldown_seconds
        string severity
        jsonb interlocks
        timestamptz last_triggered_at
        timestamptz created_at
        timestamptz updated_at
    }

    alerts {
        string id PK
        string rule_id
        string device_id
        string severity
        string status
        string title
        string message
        float metric_value
        float threshold
        boolean interlock_blocked
        string ack_note
        timestamptz acknowledged_at
        timestamptz resolved_at
        timestamptz created_at
        timestamptz updated_at
    }

    users {
        string id PK
        string email UK
        string full_name
        string role
        string password_hash
        jsonb assigned_zones
        boolean is_active
        timestamptz created_at
    }

    telemetry_readings ||--o{ telemetry_hourly : "aggregated by time_bucket"
    automation_rules ||--o{ alerts : "deduplicated by device_id + rule_id"
```

### Alembic Migration Chain

| Revision ID | File | Schema Changes |
| :--- | :--- | :--- |
| `0001_create_telemetry_hypertable` | [0001_create_telemetry_hypertable.py](./backend/alembic/versions/0001_create_telemetry_hypertable.py) | Enables `timescaledb`, creates `telemetry_readings` with `(device_id, recorded_at)` PK, converts to 1-day chunk hypertable, adds descending composite indexes |
| `0002_create_rules_and_alerts` | [0002_create_rules_and_alerts.py](./backend/alembic/versions/0002_create_rules_and_alerts.py) | Creates `automation_rules` and `alerts` with `ix_alerts_device_rule_status` |
| `0003_telemetry_hourly_cagg` | [0003_create_telemetry_hourly_cagg.py](./backend/alembic/versions/0003_create_telemetry_hourly_cagg.py) | Creates `telemetry_hourly` continuous aggregate (`materialized_only = false`) + 5-min refresh policy inside `autocommit_block()` (<= 32-char ID for `alembic_version`) |
| `0004_create_users_table` | [0004_create_users_table.py](./backend/alembic/versions/0004_create_users_table.py) | Creates `users` table with unique `ix_users_email` index |

---

## 8. Security, RBAC & Current MVP Boundaries

### Authentication Mechanisms

- **User Sessions:** Passwords hashed with `pwdlib[argon2]`; stateless 8-hour JWT Bearer tokens signed with HS256 (`PyJWT`).
- **Device Telemetry Ingestion:** `POST /api/v1/ingest/telemetry` validates the shared `X-Device-API-Key` header against `INGEST_API_KEY`.

### Single-Company RBAC Matrix

| Capability | `admin` (`admin@agripulse.local`) | `agronomist` (`agronomist@agripulse.local`) | `field_operator` (`operator@agripulse.local`) |
| :--- | :--- | :--- | :--- |
| Zone Scope | All zones | All zones | Assigned only (`field-north`, `greenhouse-alpha`) |
| View Telemetry & History | Yes (all) | Yes (all) | Assigned zones only (`utilities` returns `403` / filtered out) |
| Manage Automation Rules (`POST`/`PATCH`/`DELETE`/Evaluate) | Yes | Yes | No (`403`) |
| Acknowledge / Resolve Alerts | Yes | Yes | Assigned zones only |
| Manual Device Commands (`POST /api/v1/devices/*/commands`) | Yes | No (`403`) | Assigned zones only |
| Analytics & CSV/PDF Report Exports | Yes | Yes | No (`403`) |
| List Users (`GET /api/v1/users`) | Yes | No (`403`) | No (`403`) |
| Simulator Clock & Fault Controls (`/api/v1/sim/*`) | Yes | No (`403`) | No (`403`) |

### Current MVP Boundaries & Production Hardening Checklist

The following trade-offs are documented transparently in the codebase and ADRs (`0005`, `0006`):

1. **WebSocket Authentication & Filtering:** `WS /ws/telemetry` does not require a JWT handshake or filter broadcast frames by `field_operator` zone assignment in the current MVP.
2. **Demo Login Endpoint:** `POST /api/v1/auth/demo-login` and frontend auto-demo login are enabled for showcase convenience and must be gated off in production builds.
3. **JWT Signing Secret Length:** `.env.example` provides a 27-byte development `JWT_SECRET` (`dev-change-me-in-production`), which triggers `PyJWT`'s `InsecureKeyLengthWarning` (< 32 bytes). Production environments must provide a >= 32-byte random key.
4. **Read-Only Simulator Metadata Fetches:** `/map` currently fetches static zone polygons and initial device metadata from `GET ${NEXT_PUBLIC_SIMULATOR_URL}/api/v1/{zones,devices}`, while all commands and simulator controls route through authenticated `backend/` APIs.
5. **Frontend OpenAPI Type Sync:** [frontend/package.json](./frontend/package.json) includes `openapi-typescript`, and [AGENTS.md](./AGENTS.md) reserves `frontend/src/types/api.d.ts` for generated FastAPI OpenAPI types (not yet generated as a checked-in artifact; component slices currently maintain typed `types.ts` interfaces).

---

## 9. Scaling & Reliability Boundary (Current vs. Planned)

| Concern | Current Single-Worker MVP Implementation | Planned Multi-Worker Scaling Path (`redis:7-alpine`) |
| :--- | :--- | :--- |
| **WebSocket Fan-Out** | In-process `TelemetryWebSocketManager.active_connections` set | Publish envelopes to Redis Pub/Sub channels subscribed by every Uvicorn worker |
| **Device Shadows & Buffers** | In-process `TelemetryStore.latest` dict + 600-point `ring_buffer` (hydrated from TimescaleDB on startup) | Shared Redis hashes / streams synchronized across backend replicas |
| **Rule Cooldowns** | In-process `RulesEngine` cache + `automation_rules.last_triggered_at` persisted in PostgreSQL | Atomic Redis TTL keys (`SET ... NX EX`) for multi-worker cooldown locking |
| **Time-Series Persistence** | TimescaleDB 1-day hypertable chunks + `telemetry_hourly` continuous aggregate | Add TimescaleDB chunk compression and data retention policies |

---

## 10. Testing & Verification Architecture

- **Backend Unit & API Tests ([backend/tests/](./backend/tests)):** Covers health, telemetry ingestion/history/summary, rules engine safety interlocks, cooldowns, alert deduplication, analytics/CSV/PDF exports, and RBAC + zone scoping (`uv run --python 3.12 pytest -v` and `ruff check .`).
- **Simulator Physics Tests ([simulator/tests/test_physics.py](./simulator/tests/test_physics.py)):** Verifies coupled irrigation-cistern-soil conservation, clock pause/scaling, and fault signatures (`uv run --python 3.12 pytest -v` and `ruff check .`).
- **Frontend Build & Type Verification:** Runs `npm run typecheck`, `npm run lint`, and `npm run build` inside `node:22-alpine`.
- **Live End-to-End Smoke Verification:** [.agents/skills/e2e-verification-and-demo/scripts/smoke_check.py](./.agents/skills/e2e-verification-and-demo/scripts/smoke_check.py) validates Demo Auth login, backend/simulator health, telemetry freshness, WebSocket/analytics availability, and frontend reachability against the running Compose stack.

---

## 11. Architecture Decision Records

| ADR | Decision | Status |
| :--- | :--- | :--- |
| [ADR-0001](./docs/adr/0001-decoupled-physics-simulator-service.md) | Decoupled Physics-Coupled Device Simulator Service | Accepted |
| [ADR-0002](./docs/adr/0002-timescaledb-hypertables-and-continuous-aggregates.md) | Single PostgreSQL 16 + TimescaleDB Store for Relational & Time-Series Data | Accepted |
| [ADR-0003](./docs/adr/0003-si-unit-standardization-and-relative-time-windows.md) | SI Unit Standardization & Relative-Anchor Time-Window Queries | Accepted |
| [ADR-0004](./docs/adr/0004-closed-loop-rules-safety-interlocks-and-alert-lifecycle.md) | Closed-Loop Automation Rules, Hardcoded Safety Interlocks & Alert Lifecycle | Accepted |
| [ADR-0005](./docs/adr/0005-realtime-websockets-and-redis-scaling-boundary.md) | WebSocket Event Envelopes & Redis Horizontal Scaling Boundary | Accepted |
| [ADR-0006](./docs/adr/0006-jwt-argon2-rbac-and-zone-scoping.md) | Single-Company JWT/Argon2 RBAC, Zone Scoping & Demo Role Switcher | Accepted |
| [ADR-0007](./docs/adr/0007-leaflet-geospatial-map-with-offline-blueprint-mode.md) | SSR-Safe Leaflet Geospatial Map with Offline Blueprint Mode | Accepted |
| [ADR-0008](./docs/adr/0008-report-generation-and-documentation-tooling.md) | Pure-Python `fpdf2` for Runtime Reports vs. Pandoc + Typst for SRS Documentation | Accepted |
| [ADR-0009](./docs/adr/0009-local-first-docker-compose-and-port-isolation.md) | Local-First Docker Compose Stack, Pinned Runtimes & Configurable Conflict-Free Host Ports | Accepted |
