# Architecture Decision Records (ADRs)

This directory captures the significant architectural and design decisions for **AgriPulse** using a lightweight MADR / Nygard format (`Status`, `Date`, `Context`, `Decision`, `Alternatives Considered`, `Consequences`, and `References`).

For a unified overview of how these decisions fit together across services, see [ARCHITECTURE.md](../../ARCHITECTURE.md).

## ADR Index

| ID | Title | Status | Date |
| :--- | :--- | :--- | :--- |
| [ADR-0001](./0001-decoupled-physics-simulator-service.md) | Decoupled Physics-Coupled Device Simulator Service | Accepted | 2026-12-17 |
| [ADR-0002](./0002-timescaledb-hypertables-and-continuous-aggregates.md) | Single PostgreSQL 16 + TimescaleDB Store for Relational & Time-Series Data | Accepted | 2026-12-17 |
| [ADR-0003](./0003-si-unit-standardization-and-relative-time-windows.md) | SI Unit Standardization & Relative-Anchor Time-Window Queries | Accepted | 2026-12-17 |
| [ADR-0004](./0004-closed-loop-rules-safety-interlocks-and-alert-lifecycle.md) | Closed-Loop Automation Rules, Hardcoded Safety Interlocks & Alert Lifecycle | Accepted | 2026-12-17 |
| [ADR-0005](./0005-realtime-websockets-and-redis-scaling-boundary.md) | WebSocket Event Envelopes & Redis Horizontal Scaling Boundary | Accepted | 2026-12-17 |
| [ADR-0006](./0006-jwt-argon2-rbac-and-zone-scoping.md) | Single-Company JWT/Argon2 RBAC, Zone Scoping & Demo Role Switcher | Accepted | 2026-12-17 |
| [ADR-0007](./0007-leaflet-geospatial-map-with-offline-blueprint-mode.md) | SSR-Safe Leaflet Geospatial Map with Offline Blueprint Mode | Accepted | 2026-12-17 |
| [ADR-0008](./0008-report-generation-and-documentation-tooling.md) | Pure-Python `fpdf2` for Runtime Reports vs. Pandoc + Typst for SRS Documentation | Accepted | 2026-12-17 |
| [ADR-0009](./0009-local-first-docker-compose-and-port-isolation.md) | Local-First Docker Compose Stack, Pinned Runtimes & Configurable Conflict-Free Host Ports | Accepted | 2026-12-17 |

## Lifecycle & Conventions

- **Proposed**: Under review; not yet enforced across services.
- **Accepted**: Active decision reflected in the running codebase and workspace invariants.
- **Deprecated**: Retained for historical context; should not be used for new work.
- **Superseded**: Replaced by a newer ADR (link to the superseding record).

New ADRs should be numbered sequentially (`0010-...md`) and include:

```markdown
# ADR-NNNN: Short Title

- **Status:** Proposed | Accepted | Deprecated | Superseded
- **Date:** YYYY-MM-DD

## Context
## Decision
## Alternatives Considered
## Consequences
## References
```
