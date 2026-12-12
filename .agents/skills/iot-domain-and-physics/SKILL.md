---
name: iot-domain-and-physics
description: >-
  Use when adding or modifying simulated agricultural devices, telemetry payloads,
  SI unit conventions, coupled physics equations, or fault injection scenarios in
  simulator/ or backend/.
---

# IoT Domain & Coupled Physics

## Device Families & SI Units
Always store and transmit metrics in SI units; see [device-catalog.md](./references/device-catalog.md) for full JSON schemas, valid ranges, and seeded farm topology:
- **Irrigation (`irrigation`):** `flow_l_min` (`l_per_min`), `total_liters` (`liters`), `power_watts` (`watts`); actuators `valve_state` (`OPEN` | `CLOSED`), `pump_active` (`bool`).
- **Soil (`soil`):** `moisture_pct` (`percent`), `temp_c` (`celsius`), `ph` (`ph`), `ec_ms_cm` (`ms_per_cm`).
- **Storage (`storage`):** `level_pct` (`percent`), `volume_l` (`liters`) for cisterns/tanks; `fill_pct` (`percent`), `temp_c` (`celsius`), `humidity_pct` (`percent`) for silos.
- **Greenhouse (`greenhouse`):** `temp_c` (`celsius`), `humidity_pct` (`percent`), `co2_ppm` (`ppm`); actuators `heater_on` (`bool`), `vent_open` (`bool`), `co2_injector_on` (`bool`).

## Coupled Physics Rules
1. **Irrigation → Cistern → Soil Loop:**
   - When an irrigation valve is `OPEN`, pump is healthy, and linked cistern `volume_l > 0`:
     - Nominal flow is `45.0 L/min` (`85.0 L/min` when `pipe_leak` is active).
     - Cistern drains by `flow_l_min * dt_minutes` (clamped at `0.0`).
     - Linked soil moisture rises by `+0.35% / min` during nominal watering, or `0.0% / min` during `pipe_leak`.
   - Natural soil evaporation reduces `moisture_pct` continuously (`-0.02% / min`, doubled during `heatwave`).
2. **Greenhouse Climate Loop:**
   - Outdoor temperature follows a diurnal sine curve (`+12.0°C` during `heatwave`).
   - Heater raises `temp_c` and gently lowers `humidity_pct`; open vents pull `temp_c`, `humidity_pct`, and `co2_ppm` toward outdoor ambient (`20°C`, `55%`, `420 ppm`); CO₂ injector raises `co2_ppm` toward `1000 ppm`.
3. **Fault Signatures:**
   - `pipe_leak`: high flow (`85 L/min`), rapid cistern drop, zero soil moisture gain.
   - `sensor_offline`: device status becomes `offline` and is omitted from telemetry batches.
   - `pump_failure`: forces `pump_active=False`, `flow_l_min=0.0`, status `fault`.
   - `heatwave`: `+12°C` ambient boost + faster soil evaporation.
   - `cistern_refill`: restores cistern to `95%` and clears automatically.

## Verification Checklist
1. Keep `simulator/sim/models.py` telemetry fields aligned with `backend/app/schemas/telemetry.py`.
2. Run `uv run --python 3.12 pytest -v` inside `simulator/` after any physics or device catalog change.
