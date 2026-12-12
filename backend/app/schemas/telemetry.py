"""Telemetry ingest, shadow read, history, and KPI summary schemas."""

from datetime import datetime
from enum import StrEnum
from typing import Literal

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


TimeWindow = Literal["5m", "15m", "1h", "6h", "24h"]


class TelemetryReading(BaseModel):
    device_id: str
    family: DeviceFamily
    zone_id: str
    recorded_at: datetime
    status: DeviceStatus = DeviceStatus.ONLINE
    metrics: dict[str, float] = Field(default_factory=dict)


class TelemetryBatch(BaseModel):
    readings: list[TelemetryReading]


class IngestResponse(BaseModel):
    accepted: int
    received_at: datetime


class TelemetryPoint(BaseModel):
    recorded_at: datetime
    status: DeviceStatus
    metrics: dict[str, float]


class TelemetryHistoryResponse(BaseModel):
    device_id: str
    family: DeviceFamily | None = None
    zone_id: str | None = None
    window: TimeWindow
    point_count: int
    points: list[TelemetryPoint]


class TelemetrySummaryResponse(BaseModel):
    total_devices: int
    online_devices: int
    fault_devices: int
    offline_devices: int
    total_readings_stored: int
    active_flow_l_min: float
    cistern_level_pct: float | None = None
    avg_soil_moisture_pct: float | None = None
    greenhouse_temp_c: float | None = None
    last_ingest_at: datetime | None = None
