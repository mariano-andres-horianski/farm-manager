# AgriPulse Device Catalog & Seeded Farm Topology

## Seeded Farm Topology
| Device ID | Family | Zone | Initial State & Key Metrics |
| :--- | :--- | :--- | :--- |
| `cistern-01` | `storage` | `utilities` | 20,000 L capacity, starts at `78.0%` (`15600.0 L`) |
| `silo-01` | `storage` | `utilities` | Grain silo: `fill_pct: 64.0`, `temp_c: 19.5`, `humidity_pct: 48.0` |
| `irrig-north-01` | `irrigation` | `field-north` | Linked to `cistern-01` & `soil-north-01`; `valve_state: "CLOSED"`, `pump_active: false`, `flow_l_min: 0.0`, `total_liters: 0.0` |
| `soil-north-01` | `soil` | `field-north` | `moisture_pct: 34.0`, `temp_c: 21.5`, `ph: 6.6`, `ec_ms_cm: 1.4` |
| `gh-alpha-01` | `greenhouse` | `greenhouse-alpha` | `temp_c: 23.0`, `humidity_pct: 62.0`, `co2_ppm: 480.0`, actuators all `false` |

## Telemetry Ingest Payload (`POST /api/v1/ingest/telemetry`)
```json
{
  "readings": [
    {
      "device_id": "soil-north-01",
      "family": "soil",
      "zone_id": "field-north",
      "recorded_at": "2026-12-09T16:00:00Z",
      "status": "online",
      "metrics": {
        "moisture_pct": 34.0,
        "temp_c": 21.5,
        "ph": 6.6,
        "ec_ms_cm": 1.4
      }
    }
  ]
}
```

## Supported Device Commands (`POST /api/v1/devices/{id}/commands`)
- Irrigation (`irrig-*`):
  - `{"action": "open_valve"}`
  - `{"action": "close_valve"}`
- Greenhouse (`gh-*`):
  - `{"action": "set_heater", "value": true}`
  - `{"action": "set_vent", "value": true}`
  - `{"action": "set_co2_injector", "value": true}`

## Valid Operating Ranges
- `moisture_pct`, `humidity_pct`, `level_pct`, `fill_pct`: `0.0 .. 100.0`
- `ph`: `3.5 .. 9.5`
- `ec_ms_cm`: `0.0 .. 10.0`
- `co2_ppm`: `300.0 .. 2500.0`
- `temp_c`: `-20.0 .. 65.0`
