"""Pydantic v2 schemas for continuous-aggregate analytics and report exports."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

AnalyticsRange = Literal["1h", "6h", "24h", "7d"]


class HourlyRollupBucket(BaseModel):
    bucket: datetime
    device_id: str
    family: str
    zone_id: str
    reading_count: int
    avg_moisture_pct: float | None = None
    avg_temp_c: float | None = None
    avg_level_pct: float | None = None
    avg_flow_l_min: float | None = None
    water_dispensed_l: float = 0.0
    estimated_energy_kwh: float = 0.0


class ZoneComparisonRow(BaseModel):
    zone_id: str
    device_count: int
    reading_count: int
    water_dispensed_l: float
    estimated_energy_kwh: float
    avg_moisture_pct: float | None = None
    avg_temp_c: float | None = None
    open_alert_count: int = 0


class AnalyticsOverviewResponse(BaseModel):
    range: AnalyticsRange
    generated_at: datetime
    total_readings: int
    total_water_dispensed_l: float
    total_energy_kwh: float
    active_alerts: int
    resolved_alerts: int
    buckets: list[HourlyRollupBucket]
    zones: list[ZoneComparisonRow]
