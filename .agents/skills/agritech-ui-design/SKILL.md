---
name: agritech-ui-design
description: >-
  Use when building or styling Next.js App Router pages, status cards, Leaflet farm
  maps, Recharts time-series charts, WebSocket state sync, or the Demo Simulator
  drawer in frontend/.
---

# Agritech UI Design & Frontend Patterns

## Visual Language & Semantic Tokens
Use the CSS variables defined in `frontend/src/app/globals.css`:
- **Nominal / Healthy:** `--status-nominal` (emerald)
- **Warning / Attention:** `--status-warning` (amber)
- **Critical / Fault / Leak:** `--status-critical` (rose)
- **Offline / Disconnected:** `--status-offline` (slate)
- Always apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to live telemetry numbers so streaming updates never cause layout jitter.
- Display exact SI unit suffixes (`°C`, `%`, `L`, `L/min`, `ppm`, `mS/cm`, `pH`).

## Required Technical Patterns
1. **SSR-Safe Leaflet Maps:** `leaflet` accesses `window` on import. Always load map components via `next/dynamic(..., { ssr: false })` with an explicit skeleton fallback.
2. **TanStack Query + WebSocket Sync:** Fetch initial snapshots via REST (`useQuery`) and patch the query cache on incoming `/ws/telemetry` events (`telemetry.update`, `alert.triggered`, `command.status`). Never open duplicate WebSocket connections per widget—use one shared provider/store.
3. **Portfolio Reviewer UX:**
   - Provide a **one-click Demo Role Switcher** (`Admin`, `Agronomist`, `Field Operator`) on login/header for rapid RBAC demonstration.
   - Keep the **Demo Simulator ("God Mode") Drawer** accessible from any screen for `admin`, exposing clock speed (`1x` / `10x` / `60x`), pause/resume, and fault injection buttons (`Pipe Leak`, `Heatwave`, `Pump Failure`, `Sensor Offline`, `Refill Cistern`).
4. **Resilient States:** Every panel must render distinct loading, empty, and backend-unreachable error states.
