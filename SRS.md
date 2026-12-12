---
title: "Software Requirements Specification (SRS)"
subtitle: "AgriPulse — Agricultural IoT Monitoring, Closed-Loop Automation & Physics Simulator"
author: "Mariano Andres Horianski"
date: "2026-12-12"
header-includes:
  - |
    ```{=typst}
    #show figure.where(kind: table): set block(breakable: true)
    #show figure.where(kind: table): set align(left)
    #show table.cell: set par(justify: false)
    #set table(
      inset: 5pt,
      stroke: (x: none, y: 0.4pt + luma(215)),
      fill: (_, y) => if y == 0 { luma(242) } else { none },
    )
    #show heading: set block(sticky: true)
    ```
---

# Introduction

## Purpose

This Software Requirements Specification (SRS) defines the functional, non-functional, interface, and architectural requirements for **AgriPulse** in accordance with IEEE 830 / ISO/IEC/IEEE 29148. It captures the requirements elicited for a portfolio showcase platform demonstrating full-stack development, distributed IoT telemetry ingestion, closed-loop automation with hardware safety interlocks, and coupled physical device simulation.

## Scope

AgriPulse monitors simulated agricultural field, storage, and greenhouse devices belonging to a single agricultural enterprise across multiple farm zones. The system comprises:

1. A **Core Platform Backend** (`FastAPI`, `TimescaleDB`, `Redis`) handling telemetry ingestion, time-series persistence, WebSocket broadcasting, IF-THEN automation rules, alert lifecycle management, RBAC authentication, and CSV/PDF reporting.
2. A **Standalone Device Fleet Simulator** (`FastAPI`) running a coupled agricultural physics loop and exposing device-command, simulation-clock, and fault-injection REST APIs.
3. A **Web Operations Dashboard** (`Next.js` App Router, `TypeScript`, `Tailwind CSS`, `Leaflet`, `Recharts`) providing an interactive farm map, live telemetry charts, rules & alert triage, continuous-aggregate analytics, and an admin Demo Simulator drawer.

## Definitions and Acronyms

| Term | Definition |
| :----------------------- | :---------------------------------------------------------------- |
| **Closed-Loop Automation** | Telemetry-driven rule evaluation that automatically dispatches actuator commands back to devices. |
| **Continuous Aggregate** | TimescaleDB materialized rollup view (`telemetry_hourly`) refreshed automatically over raw hypertables. |
| **Device Shadow** | Latest known telemetry metrics and operational status cached per device ID. |
| **Dry-Run Interlock** | Safety guard preventing irrigation pump/valve activation when water cistern reserve is below 15.0%. |
| **Hypertable** | TimescaleDB time-partitioned PostgreSQL table (`telemetry_readings`) keyed by `(device_id, recorded_at)`. |
| **RBAC** | Role-Based Access Control (`admin`, `agronomist`, `field_operator`). |
| **SI Units** | Standardized storage/wire units (`celsius`, `percent`, `liters`, `l_per_min`, `ppm`, `ms_per_cm`, `ph`, `watts`). |

# Overall Description

## Product Perspective

AgriPulse uses a decoupled, containerized microservice topology so the monitoring backend behaves identically toward the simulator as it would toward physical IoT gateways:

- `frontend` (`:3001` host / `:3000` container) communicates exclusively with `backend` via REST and WebSockets (`WS /ws/telemetry`), plus simulator read-only geometry for map rendering.
- `backend` (`:8010` host / `:8000` container) persists data in `db` (`TimescaleDB`) and `redis`, dispatches actuator commands to `simulator` over HTTP, and never imports `simulator` source modules.
- `simulator` (`:8011` host / `:8001` container) steps physical equations periodically and pushes telemetry batches to `backend` authenticated by `X-Device-API-Key`.

## User Roles and RBAC Matrix

| Role | Zone Scope | Allowed Capabilities |
| :---------------------- | :------------------- | :-------------------------------------------------------- |
| **Admin** (`admin`) | All zones | User listing, zones/devices, manual commands, rules CRUD, alert triage, analytics, CSV/PDF export, simulator clock & fault controls. |
| **Agronomist** (`agronomist`) | All zones | View all telemetry, map, and analytics; create/edit/delete/evaluate rules; export CSV/PDF reports; acknowledge/resolve alerts. Read-only on actuators. |
| **Field Operator** (`field_operator`) | Assigned zones only | View assigned zones/telemetry, send manual device commands in assigned zones, acknowledge/resolve assigned-zone alerts. No analytics or rule edits. |

## Operating Environment

- **Runtime:** Local-first Docker Compose (`docker compose up --build`) with 5 services: `db` (`timescale/timescaledb:latest-pg16`, `:5433`), `redis` (`redis:7-alpine`, `:6379`), `backend` (`python:3.12-slim`), `simulator` (`python:3.12-slim`), and `frontend` (`node:22-alpine`).
- **Client Browsers:** Modern desktop and mobile browsers supporting WebSockets, ES2022, and SVG/Canvas rendering.

## Constraints

1. **Strict Service Decoupling:** `backend` must never import Python modules from `simulator` or mutate physics directly; control flows solely through `POST /api/v1/devices/{id}/commands`.
2. **SI Unit Standardization:** All backend storage and telemetry APIs use SI units; unit formatting occurs only in the frontend/report presentation layer.
3. **Offline Map Option:** Map visualization must remain usable without external internet access via an offline engineering grid mode.
4. **Local-First Execution:** No paid cloud APIs or external map API keys are required to boot and demonstrate the full stack.

# Functional Requirements

## Core Simulation, Ingestion, and Streaming

| ID | Requirement | Priority | Acceptance Criteria |
| :-------- | :----------------------- | :-------- | :--------------------------------------------------------------- |
| **FR-01** | **Four Simulated Device Families** | Must | System models smart irrigation (`irrig-north-01`), soil probes (`soil-north-01`), storage tanks/silos (`cistern-01`, `silo-01`), and greenhouse climate controllers (`gh-alpha-01`). |
| **FR-02** | **Coupled Agricultural Physics** | Must | Opening `irrig-north-01` valve produces nominal flow (`45 L/min`), drains `cistern-01` volume, and raises `soil-north-01` moisture; greenhouse heater, vents, and CO2 injector shift indoor readings against a diurnal outdoor curve. |
| **FR-03** | **API-Key Telemetry Ingestion & Hypertable Storage** | Must | `POST /api/v1/ingest/telemetry` rejects missing/invalid `X-Device-API-Key` with HTTP `401` and persists valid readings into the `telemetry_readings` TimescaleDB hypertable. |
| **FR-04** | **Real-Time WebSocket Streaming** | Must | `WS /ws/telemetry` pushes initial device shadows on connect and broadcasts `telemetry.update`, `command.status`, `alert.triggered`, and `alert.updated` envelopes in real time. |
| **FR-05** | **Live Telemetry & History Charts (`/telemetry`)** | Must | `/telemetry` displays fleet KPI cards, streaming Recharts `AreaChart` with Min/Avg/Max/Latest statistics, `5m`–`24h` time windows, and a clickable device shadow table. |

## Map, Remote Control, and Closed-Loop Automation

| ID | Requirement | Priority | Acceptance Criteria |
| :-------- | :----------------------- | :-------- | :--------------------------------------------------------------- |
| **FR-06** | **Interactive Farm Map (`/map`)** | Must | Dedicated `/map` page renders zone polygons, live pipe-flow lines, status-colored pins, quick actuator popups, and a 3-mode base layer switcher (`Satellite`, `OpenStreetMap`, `Offline Blueprint`). |
| **FR-07** | **Manual Remote Device Control** | Must | `POST /api/v1/devices/{id}/commands` verifies `admin` or zone-authorized `field_operator` role, proxies command to `simulator`, and broadcasts `command.status`. |
| **FR-08** | **IF-THEN Automation Rules & Cooldowns** | Must | `RulesEngine` evaluates incoming batches against persisted IF-THEN rules, supports CRUD/manual evaluation, and suppresses repeat triggers within `cooldown_seconds`. |
| **FR-09** | **Hardware Dry-Run Safety Interlock** | Must | `open_valve` on `irrig-*` devices is automatically blocked if `cistern-01` `level_pct < 15.0`, raising a `CRITICAL` `interlock_blocked` alert instead of dispatching the command. |
| **FR-10** | **Alert Deduplication & Lifecycle** | Must | Active alerts deduplicate on `(device_id, rule_id)` while `OPEN` or `ACKNOWLEDGED` and transition cleanly through `OPEN -> ACKNOWLEDGED -> RESOLVED` with operator notes. |

## Analytics, Security, and Demo Controls

| ID | Requirement | Priority | Acceptance Criteria |
| :-------- | :----------------------- | :-------- | :--------------------------------------------------------------- |
| **FR-11** | **Continuous-Aggregate Analytics (`/analytics`)** | Must | TimescaleDB `telemetry_hourly` view aggregates water dispensed, estimated pump energy (`kWh`), and environmental averages across `1h`–`7d` ranges and zone comparison rows. |
| **FR-12** | **CSV and PDF Executive Reports** | Must | `GET /api/v1/reports/export.csv` and `export.pdf` return downloadable `text/csv` and `application/pdf` reports scoped to the selected analytics range. |
| **FR-13** | **JWT/Argon2 Auth & Demo Role Switcher** | Must | Supports `POST /api/v1/auth/login` (Argon2 + HS256 JWT), `/login` persona cards, and a header Demo Role Switcher (`Admin`, `Agronomist`, `Operator`) enforcing RBAC and zone scoping. |
| **FR-14** | **Admin Demo Simulator Drawer** | Should | Admin-only slide-over drawer controls clock pause/speed (`1x`/`10x`/`60x`), one-click closed-loop pipe-leak demo, cistern refill, and fault toggles (`pipe_leak`, `heatwave`, `pump_failure`, `sensor_offline`). |

# Non-Functional Requirements

| ID | Category | Requirement | Target / Verification |
| :-------- | :-------------- | :-------------------------------------- | :------------------------------------ |
| **NFR-01** | **Decoupling** | Zero shared Python imports between `backend/` and `simulator/`. | Code inspection and independent Docker images. |
| **NFR-02** | **Latency** | Telemetry updates propagate from simulator tick to UI within 3 seconds. | 2s simulator tick + immediate WebSocket fan-out. |
| **NFR-03** | **Security** | Passwords hashed with Argon2; API endpoints protected by HS256 Bearer JWT. | `pwdlib` + `PyJWT`; unauthenticated requests return HTTP `401`. |
| **NFR-04** | **Portability** | Full stack boots locally with one command on Docker Desktop. | `docker compose up --build` starts all 5 healthy services. |
| **NFR-05** | **Resilience** | Simulator survives backend downtime; UI displays explicit error/loading states and supports offline map grid. | Verified standalone `simulator` loop and `Offline Blueprint` mode. |
| **NFR-06** | **Data Integrity** | Database schema and seed data apply idempotently on container startup. | `alembic upgrade head` (`0001`–`0004`) + idempotent seeders. |
| **NFR-07** | **UI Ergonomics** | Live numeric metrics use `tabular-nums` and semantic status colors (`nominal`, `warning`, `critical`, `offline`). | Verified across Overview, `/map`, `/telemetry`, `/rules`, and `/analytics`. |
| **NFR-08** | **Testability** | Automated unit/integration tests and static linting cover backend, physics simulator, and Next.js build. | `pytest`, `ruff check`, and `next build` typecheck/lint pass cleanly. |

# External Interfaces and Data Model

## User and API Interfaces

| Interface | Endpoint / Route | Description |
| :------------------ | :---------------------------------------- | :-------------------------------------------------- |
| **Web UI Routes** | `/`, `/map`, `/telemetry`, `/rules`, `/analytics`, `/login` | Next.js App Router views with shared header nav, Role Switcher, and Admin Simulator Drawer. |
| **Auth & Users** | `/api/v1/auth/{login,demo-login,me}`, `/api/v1/users` | Credential login, demo role switch, profile inspection, admin user list. |
| **Telemetry & WS** | `/api/v1/ingest/telemetry`, `/api/v1/telemetry/{latest,history,summary}`, `WS /ws/telemetry` | API-key ingest, zone-scoped shadows/history, KPI summary, live event stream. |
| **Control & Sim** | `/api/v1/devices/{id}/commands`, `/api/v1/sim/{clock,faults}`, `/api/v1/zones` | RBAC-protected command & simulator proxies on backend; zone geometry on simulator. |
| **Rules & Alerts** | `/api/v1/rules/**`, `/api/v1/alerts/{id}/{acknowledge,resolve}` | Rule CRUD/evaluation and deduplicated alert lifecycle endpoints. |
| **Analytics & Export** | `/api/v1/analytics/overview`, `/api/v1/reports/export.{csv,pdf}` | Continuous-aggregate rollups and downloadable CSV/PDF executive reports. |

## Core Persisted Data Entities

| Entity / View | Storage | Key Columns |
| :----------------------------- | :------------------------------- | :---------------------------------------------------- |
| **`telemetry_readings`** | TimescaleDB Hypertable | `device_id` (PK), `recorded_at` (PK), `family`, `zone_id`, `status`, `metrics` (JSONB) |
| **`telemetry_hourly`** | TimescaleDB Continuous Aggregate | `bucket`, `device_id`, `family`, `zone_id`, `reading_count`, `water_dispensed_l`, `avg_power_watts` |
| **`automation_rules`** | PostgreSQL Table | `id` (PK), `source_device_id`, `metric`, `operator`, `threshold`, `action`, `cooldown_seconds`, `interlocks` (JSONB) |
| **`alerts`** | PostgreSQL Table | `id` (PK), `rule_id`, `device_id`, `severity`, `status`, `interlock_blocked`, `ack_note`, `acknowledged_at`, `resolved_at` |
| **`users`** | PostgreSQL Table | `id` (PK), `email` (unique), `full_name`, `role`, `password_hash`, `assigned_zones` (JSONB) |

# Open Questions, Assumptions, and Out of Scope

## Assumptions

1. **Synthetic Farm Coordinates:** Demo estate coordinates are placed in agricultural farmland near Pergamino, Buenos Aires Province (`-33.8900, -60.5705`) for realistic satellite/street map alignment while keeping physics decoupled from GPS.
2. **Single-Company Tenancy:** All sites, zones, and devices belong to one organization with three fixed roles (`admin`, `agronomist`, `field_operator`).
3. **Default Port Allocation:** Host ports (`3001`, `8010`, `8011`, `5433`, `6379`) are configurable via `.env` to avoid collisions with local PostgreSQL or other dev stacks.

## Open Questions

1. **TimescaleDB Retention & Compression:** Should raw 2-second `telemetry_readings` chunks enforce an automatic drop/compression policy (e.g., compress after 7 days, retain 90 days) for long-running demos?
2. **Production Secrets & TLS:** Before any public cloud deployment, `JWT_SECRET` (minimum 32-byte HMAC key) and `INGEST_API_KEY` must be rotated via environment secrets and served behind HTTPS/WSS.
3. **OpenAPI Type Generation:** Should `openapi-typescript` generation (`frontend/src/types/api.d.ts`) be automated in a CI check on pull requests?

## Out of Scope

- Multi-tenant SaaS company isolation and billing.
- Weather station sensors and mobile machinery / livestock GPS trackers.
- Real-world hardware protocol brokers (MQTT, LoRaWAN, Modbus) outside the REST/HTTP simulator boundary.
- Managed cloud production infrastructure (AWS/GCP Terraform/IaC).
