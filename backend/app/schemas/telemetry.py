"""Telemetry ingest and shadow read schemas."""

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
