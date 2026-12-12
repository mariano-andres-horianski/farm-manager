---
name: e2e-verification-and-demo
description: >-
  Use when validating Docker Compose configuration, booting the full local stack,
  running smoke checks, executing backend/simulator/frontend test suites, or verifying
  end-to-end closed-loop demo flows.
---

# E2E Verification & Demo Runbook

## 1. Static & Unit Checks (No Docker Daemon Required)
1. Validate Compose topology:
   ```powershell
   docker compose config --quiet
   ```
2. Run simulator tests & lint:
   ```powershell
   cd simulator; uv run --python 3.12 pytest -v; uv run --python 3.12 ruff check .
   ```
3. Run backend tests & lint:
   ```powershell
   cd backend; uv run --python 3.12 pytest -v; uv run --python 3.12 ruff check .
   ```

## 2. Live Stack Smoke Check (Docker Running)
1. Boot all containers:
   ```powershell
   docker compose up --build -d
   ```
2. Run the zero-dependency smoke script:
   ```powershell
   python .agents/skills/e2e-verification-and-demo/scripts/smoke_check.py
   ```
3. Verify frontend typecheck & lint inside the `node:22-alpine` container:
   ```powershell
   docker compose exec frontend npm run typecheck
   docker compose exec frontend npm run lint
   ```

## 3. Closed-Loop Portfolio Demo Scenarios
1. **Irrigation Coupling:** Open `irrig-north-01` valve (`POST /api/v1/devices/irrig-north-01/commands` with `{"action": "open_valve"}`) and set clock to `10x`; confirm `cistern-01` drops and `soil-north-01` moisture rises in `/api/v1/telemetry/latest`.
2. **Pipe Leak Fault:** Trigger `pipe_leak` on `irrig-north-01` (`POST /api/v1/sim/faults`); confirm flow spikes to `85 L/min`, cistern drains faster, and soil moisture stops rising.
