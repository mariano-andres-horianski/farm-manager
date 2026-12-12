"""Pydantic v2 models for the simulated agricultural device fleet."""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field


class DeviceFamily(StrEnum):
    IRRIGATION = "irrigation"
    SOIL = "soil"
    STORAGE = "storage"
    GREENHOUSE = "greenhouse"


class DeviceStatus(StrEnum):
    ONLINE = "online"
    OFFLINE = "offline"
    FAULT = "fault"


class FaultType(StrEnum):
    PIPE_LEAK = "pipe_leak"
    SENSOR_OFFLINE = "sensor_offline"
    HEATWAVE = "heatwave"
    PUMP_FAILURE = "pump_failure"
    CISTERN_REFILL = "cistern_refill"


class Coordinates(BaseModel):
    lat: float
    lng: float


class ZoneType(StrEnum):
    FIELD = "field"
    GREENHOUSE = "greenhouse"
    UTILITIES = "utilities"


class ZoneInfo(BaseModel):
    id: str
    name: str
    zone_type: ZoneType
    description: str
    polygon: list[tuple[float, float]]
    center: Coordinates


class DeviceState(BaseModel):
    id: str
    name: str
    family: DeviceFamily
    zone_id: str
    location: Coordinates
    status: DeviceStatus = DeviceStatus.ONLINE
    metrics: dict[str, float]
    actuators: dict[str, str | float | bool] = Field(default_factory=dict)
    updated_at: datetime


class CommandRequest(BaseModel):
    action: str
    value: float | bool | str | None = None


class CommandResponse(BaseModel):
    device_id: str
    status: str
    message: str
    state: DeviceState


class ClockState(BaseModel):
    paused: bool
    time_scale: float
    sim_time: datetime
    active_faults: list[str]


class ClockUpdateRequest(BaseModel):
    paused: bool | None = None
    time_scale: float | None = Field(default=None, ge=0.5, le=120.0)


class FaultRequest(BaseModel):
    fault_type: FaultType
    target_id: str
    active: bool = True


class FaultResponse(BaseModel):
    fault_type: FaultType
    target_id: str
    active: bool
    active_faults: list[str]


class TelemetryReading(BaseModel):
    device_id: str
    family: DeviceFamily
    zone_id: str
    recorded_at: datetime
    status: DeviceStatus
    metrics: dict[str, float]


class TelemetryBatch(BaseModel):
    readings: list[TelemetryReading]
