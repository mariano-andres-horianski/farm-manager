"""Coupled agricultural physics simulation engine."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

from sim.models import (
    ClockState,
    CommandRequest,
    CommandResponse,
    Coordinates,
    DeviceFamily,
    DeviceState,
    DeviceStatus,
    FaultRequest,
    FaultResponse,
    FaultType,
    TelemetryBatch,
    TelemetryReading,
    ZoneInfo,
    ZoneType,
)

CISTERN_CAPACITY_L = 20_000.0
NOMINAL_FLOW_L_MIN = 45.0
LEAK_FLOW_L_MIN = 85.0
SOIL_MOISTURE_GAIN_PER_MIN = 0.35
BASE_EVAP_PER_MIN = 0.02


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


class FarmWorld:
    """In-memory coupled physical state for all simulated agricultural devices."""

    def __init__(self, time_scale: float = 1.0) -> None:
        now = datetime.now(UTC)
        self.sim_time: datetime = now
        self.paused: bool = False
        self.time_scale: float = time_scale
        self.active_faults: set[tuple[FaultType, str]] = set()
        self.zones: dict[str, ZoneInfo] = self._build_initial_zones()
        self.devices: dict[str, DeviceState] = self._build_initial_devices(now)

    def _build_initial_zones(self) -> dict[str, ZoneInfo]:
        return {
            "field-north": ZoneInfo(
                id="field-north",
                name="North Soybean Field",
                zone_type=ZoneType.FIELD,
                description="Irrigated row-crop plot monitored by soil moisture & drip manifold.",
                polygon=[
                    (-33.8878, -60.5735),
                    (-33.8878, -60.5675),
                    (-33.8902, -60.5675),
                    (-33.8902, -60.5735),
                ],
                center=Coordinates(lat=-33.8890, lng=-60.5705),
            ),
            "greenhouse-alpha": ZoneInfo(
                id="greenhouse-alpha",
                name="Greenhouse Alpha",
                zone_type=ZoneType.GREENHOUSE,
                description="Climate-controlled greenhouse with heater, vents, and CO2 dosing.",
                polygon=[
                    (-33.8908, -60.5705),
                    (-33.8908, -60.5682),
                    (-33.8920, -60.5682),
                    (-33.8920, -60.5705),
                ],
                center=Coordinates(lat=-33.8914, lng=-60.56935),
            ),
            "utilities": ZoneInfo(
                id="utilities",
                name="Water & Grain Utilities Pad",
                zone_type=ZoneType.UTILITIES,
                description="Main 20,000 L irrigation cistern and north grain storage silo.",
                polygon=[
                    (-33.8908, -60.5735),
                    (-33.8908, -60.5712),
                    (-33.8920, -60.5712),
                    (-33.8920, -60.5735),
                ],
                center=Coordinates(lat=-33.8914, lng=-60.57235),
            ),
        }

    def _build_initial_devices(self, now: datetime) -> dict[str, DeviceState]:
        return {
            "cistern-01": DeviceState(
                id="cistern-01",
                name="Main Water Cistern",
                family=DeviceFamily.STORAGE,
                zone_id="utilities",
                location=Coordinates(lat=-33.8912, lng=-60.5728),
                status=DeviceStatus.ONLINE,
                metrics={"level_pct": 78.0, "volume_l": 15_600.0},
                actuators={},
                updated_at=now,
            ),
            "silo-01": DeviceState(
                id="silo-01",
                name="North Grain Silo",
                family=DeviceFamily.STORAGE,
                zone_id="utilities",
                location=Coordinates(lat=-33.8917, lng=-60.5719),
                status=DeviceStatus.ONLINE,
                metrics={"fill_pct": 64.0, "temp_c": 19.5, "humidity_pct": 48.0},
                actuators={},
                updated_at=now,
            ),
            "irrig-north-01": DeviceState(
                id="irrig-north-01",
                name="North Field Drip Manifold",
                family=DeviceFamily.IRRIGATION,
                zone_id="field-north",
                location=Coordinates(lat=-33.8891, lng=-60.5712),
                status=DeviceStatus.ONLINE,
                metrics={"flow_l_min": 0.0, "total_liters": 0.0, "power_watts": 0.0},
                actuators={"valve_state": "CLOSED", "pump_active": False},
                updated_at=now,
            ),
            "soil-north-01": DeviceState(
                id="soil-north-01",
                name="North Field Soil Probe",
                family=DeviceFamily.SOIL,
                zone_id="field-north",
                location=Coordinates(lat=-33.8888, lng=-60.5694),
                status=DeviceStatus.ONLINE,
                metrics={"moisture_pct": 34.0, "temp_c": 21.5, "ph": 6.6, "ec_ms_cm": 1.4},
                actuators={},
                updated_at=now,
            ),
            "gh-alpha-01": DeviceState(
                id="gh-alpha-01",
                name="Greenhouse Alpha Climate Controller",
                family=DeviceFamily.GREENHOUSE,
                zone_id="greenhouse-alpha",
                location=Coordinates(lat=-33.8914, lng=-60.5693),
                status=DeviceStatus.ONLINE,
                metrics={"temp_c": 23.0, "humidity_pct": 62.0, "co2_ppm": 480.0},
                actuators={"heater_on": False, "vent_open": False, "co2_injector_on": False},
                updated_at=now,
            ),
        }

    def _has_fault(self, fault_type: FaultType, target_id: str | None = None) -> bool:
        if target_id is None:
            return any(ft == fault_type for ft, _ in self.active_faults)
        return (fault_type, target_id) in self.active_faults

    def _outdoor_ambient(self) -> tuple[float, float, float]:
        hours = self.sim_time.hour + self.sim_time.minute / 60.0
        diurnal = math.sin((hours - 6.0) / 24.0 * 2.0 * math.pi)
        temp_c = 20.0 + 5.0 * diurnal
        if self._has_fault(FaultType.HEATWAVE):
            temp_c += 12.0
        humidity_pct = _clamp(55.0 - 10.0 * diurnal, 25.0, 85.0)
        return temp_c, humidity_pct, 420.0

    def step(self, dt_seconds: float) -> None:
        """Advance coupled farm physics by dt_seconds * time_scale."""
        if self.paused or dt_seconds <= 0:
            return

        scaled_seconds = dt_seconds * self.time_scale
        dt_minutes = scaled_seconds / 60.0
        self.sim_time += timedelta(seconds=scaled_seconds)

        outdoor_temp, outdoor_humidity, outdoor_co2 = self._outdoor_ambient()
        cistern = self.devices["cistern-01"]
        irrig = self.devices["irrig-north-01"]
        soil = self.devices["soil-north-01"]
        gh = self.devices["gh-alpha-01"]
        silo = self.devices["silo-01"]

        # Apply device-level fault statuses
        for dev_id, dev in self.devices.items():
            if self._has_fault(FaultType.SENSOR_OFFLINE, dev_id):
                dev.status = DeviceStatus.OFFLINE
            elif dev_id == "irrig-north-01" and self._has_fault(FaultType.PUMP_FAILURE, dev_id):
                dev.status = DeviceStatus.FAULT
            else:
                dev.status = DeviceStatus.ONLINE

        # Irrigation -> Cistern -> Soil coupling
        pump_faulted = self._has_fault(FaultType.PUMP_FAILURE, "irrig-north-01")
        pipe_leak = self._has_fault(FaultType.PIPE_LEAK, "irrig-north-01")
        valve_open = irrig.actuators.get("valve_state") == "OPEN"
        cistern_vol = cistern.metrics["volume_l"]

        if valve_open and not pump_faulted and cistern_vol > 0.0:
            irrig.actuators["pump_active"] = True
            flow = LEAK_FLOW_L_MIN if pipe_leak else NOMINAL_FLOW_L_MIN
            requested_vol = flow * dt_minutes
            actual_vol = min(requested_vol, cistern_vol)
            effective_flow = actual_vol / dt_minutes if dt_minutes > 0 else 0.0

            cistern_vol = max(0.0, cistern_vol - actual_vol)
            cistern.metrics["volume_l"] = round(cistern_vol, 2)
            cistern.metrics["level_pct"] = round((cistern_vol / CISTERN_CAPACITY_L) * 100.0, 2)

            irrig.metrics["flow_l_min"] = round(effective_flow, 2)
            irrig.metrics["total_liters"] = round(irrig.metrics["total_liters"] + actual_vol, 2)
            irrig.metrics["power_watts"] = 1450.0 if effective_flow > 0 else 0.0

            moisture_gain = 0.0 if pipe_leak else SOIL_MOISTURE_GAIN_PER_MIN * dt_minutes
        else:
            irrig.actuators["pump_active"] = False
            irrig.metrics["flow_l_min"] = 0.0
            irrig.metrics["power_watts"] = 0.0
            moisture_gain = 0.0

        evap_rate = BASE_EVAP_PER_MIN * (2.5 if self._has_fault(FaultType.HEATWAVE) else 1.0)
        next_moisture = soil.metrics["moisture_pct"] + moisture_gain - evap_rate * dt_minutes
        soil.metrics["moisture_pct"] = round(_clamp(next_moisture, 0.0, 100.0), 2)
        soil_delta = (outdoor_temp - soil.metrics["temp_c"]) * min(1.0, 0.02 * dt_minutes)
        soil.metrics["temp_c"] = round(soil.metrics["temp_c"] + soil_delta, 2)

        # Greenhouse climate coupling
        heater_on = bool(gh.actuators.get("heater_on", False))
        vent_open = bool(gh.actuators.get("vent_open", False))
        co2_on = bool(gh.actuators.get("co2_injector_on", False))

        temp_c = gh.metrics["temp_c"]
        humidity = gh.metrics["humidity_pct"]
        co2_ppm = gh.metrics["co2_ppm"]

        # Passive drift toward outdoor ambient
        temp_c += (outdoor_temp + 2.0 - temp_c) * min(1.0, 0.03 * dt_minutes)
        humidity += (outdoor_humidity + 5.0 - humidity) * min(1.0, 0.02 * dt_minutes)

        if heater_on:
            temp_c += 0.6 * dt_minutes
            humidity -= 0.25 * dt_minutes
        if vent_open:
            temp_c += (outdoor_temp - temp_c) * min(1.0, 0.25 * dt_minutes)
            humidity += (outdoor_humidity - humidity) * min(1.0, 0.25 * dt_minutes)
            co2_ppm += (outdoor_co2 - co2_ppm) * min(1.0, 0.30 * dt_minutes)
        if co2_on:
            co2_ppm += (1000.0 - co2_ppm) * min(1.0, 0.15 * dt_minutes)
        else:
            co2_ppm += (outdoor_co2 - co2_ppm) * min(1.0, 0.03 * dt_minutes)

        gh.metrics["temp_c"] = round(_clamp(temp_c, -10.0, 55.0), 2)
        gh.metrics["humidity_pct"] = round(_clamp(humidity, 10.0, 99.0), 2)
        gh.metrics["co2_ppm"] = round(_clamp(co2_ppm, 300.0, 2500.0), 1)

        # Gentle silo ambient tracking
        silo_delta = (outdoor_temp - silo.metrics["temp_c"]) * min(1.0, 0.005 * dt_minutes)
        silo.metrics["temp_c"] = round(silo.metrics["temp_c"] + silo_delta, 2)

        for dev in self.devices.values():
            dev.updated_at = self.sim_time

    def apply_command(self, device_id: str, cmd: CommandRequest) -> CommandResponse | None:
        dev = self.devices.get(device_id)
        if dev is None:
            return None

        if dev.status == DeviceStatus.OFFLINE:
            return CommandResponse(
                device_id=device_id,
                status="REJECTED",
                message="Device is offline",
                state=dev,
            )

        action = cmd.action.lower()
        if dev.family == DeviceFamily.IRRIGATION:
            if action == "open_valve":
                if self._has_fault(FaultType.PUMP_FAILURE, device_id):
                    return CommandResponse(
                        device_id=device_id,
                        status="REJECTED",
                        message="Pump fault active",
                        state=dev,
                    )
                dev.actuators["valve_state"] = "OPEN"
                dev.actuators["pump_active"] = True
                dev.updated_at = self.sim_time
                return CommandResponse(
                    device_id=device_id,
                    status="ACKED",
                    message="Irrigation valve opened",
                    state=dev,
                )
            if action == "close_valve":
                dev.actuators["valve_state"] = "CLOSED"
                dev.actuators["pump_active"] = False
                dev.metrics["flow_l_min"] = 0.0
                dev.metrics["power_watts"] = 0.0
                dev.updated_at = self.sim_time
                return CommandResponse(
                    device_id=device_id,
                    status="ACKED",
                    message="Irrigation valve closed",
                    state=dev,
                )

        if dev.family == DeviceFamily.GREENHOUSE:
            actuator_map = {
                "set_heater": "heater_on",
                "set_vent": "vent_open",
                "set_co2_injector": "co2_injector_on",
            }
            if action in actuator_map:
                dev.actuators[actuator_map[action]] = bool(cmd.value)
                dev.updated_at = self.sim_time
                return CommandResponse(
                    device_id=device_id,
                    status="ACKED",
                    message=f"Updated {actuator_map[action]}={bool(cmd.value)}",
                    state=dev,
                )

        return CommandResponse(
            device_id=device_id,
            status="REJECTED",
            message=f"Unsupported action '{cmd.action}' for device family '{dev.family}'",
            state=dev,
        )

    def apply_fault(self, req: FaultRequest) -> FaultResponse:
        if req.fault_type == FaultType.CISTERN_REFILL:
            cistern = self.devices["cistern-01"]
            cistern.metrics["level_pct"] = 95.0
            cistern.metrics["volume_l"] = round(CISTERN_CAPACITY_L * 0.95, 2)
            cistern.updated_at = self.sim_time
            return FaultResponse(
                fault_type=req.fault_type,
                target_id=req.target_id,
                active=False,
                active_faults=self._formatted_faults(),
            )

        key = (req.fault_type, req.target_id)
        if req.active:
            self.active_faults.add(key)
        else:
            self.active_faults.discard(key)

        return FaultResponse(
            fault_type=req.fault_type,
            target_id=req.target_id,
            active=req.active,
            active_faults=self._formatted_faults(),
        )

    def _formatted_faults(self) -> list[str]:
        return sorted(f"{ft.value}:{target}" for ft, target in self.active_faults)

    def clock_state(self) -> ClockState:
        return ClockState(
            paused=self.paused,
            time_scale=self.time_scale,
            sim_time=self.sim_time,
            active_faults=self._formatted_faults(),
        )

    def build_telemetry_batch(self) -> TelemetryBatch:
        readings = [
            TelemetryReading(
                device_id=dev.id,
                family=dev.family,
                zone_id=dev.zone_id,
                recorded_at=dev.updated_at,
                status=dev.status,
                metrics=dict(dev.metrics),
            )
            for dev in self.devices.values()
            if dev.status != DeviceStatus.OFFLINE
        ]
        return TelemetryBatch(readings=readings)
