"""Telemetry persistence and query service (TimescaleDB + in-memory shadow)."""

from __future__ import annotations

from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import TelemetryReadingRow
from app.schemas.telemetry import (
    DeviceFamily,
    DeviceStatus,
    TelemetryHistoryResponse,
    TelemetryPoint,
    TelemetryReading,
    TelemetrySummaryResponse,
    TimeWindow,
)

WINDOW_DELTAS: dict[TimeWindow, timedelta] = {
    "5m": timedelta(minutes=5),
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
}


class TelemetryStore:
    """Persists telemetry batches to TimescaleDB and serves latest/history/KPI queries."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession] | None = None,
    ) -> None:
        self.session_factory = session_factory
        self.latest: dict[str, TelemetryReading] = {}
        self.ring_buffer: dict[str, deque[TelemetryReading]] = defaultdict(
            lambda: deque(maxlen=600)
        )
        self.last_ingest_at: datetime | None = None

    async def hydrate_from_db(self) -> None:
        """Load the latest reading per device from TimescaleDB on startup."""
        if self.session_factory is None:
            return

        stmt = (
            select(TelemetryReadingRow)
            .distinct(TelemetryReadingRow.device_id)
            .order_by(TelemetryReadingRow.device_id, TelemetryReadingRow.recorded_at.desc())
        )
        async with self.session_factory() as session:
            rows = (await session.scalars(stmt)).all()

        for row in rows:
            reading = TelemetryReading(
                device_id=row.device_id,
                family=DeviceFamily(row.family),
                zone_id=row.zone_id,
                recorded_at=row.recorded_at,
                status=DeviceStatus(row.status),
                metrics=dict(row.metrics),
            )
            self.latest[reading.device_id] = reading
            if self.last_ingest_at is None or reading.recorded_at > self.last_ingest_at:
                self.last_ingest_at = reading.recorded_at

    async def record_batch(self, readings: list[TelemetryReading]) -> int:
        """Persist readings to TimescaleDB (if enabled) and update latest shadow."""
        if not readings:
            return 0

        now = datetime.now(UTC)
        self.last_ingest_at = now
        for reading in readings:
            self.latest[reading.device_id] = reading
            self.ring_buffer[reading.device_id].append(reading)

        if self.session_factory is not None:
            values = [
                {
                    "device_id": r.device_id,
                    "recorded_at": r.recorded_at,
                    "family": r.family.value,
                    "zone_id": r.zone_id,
                    "status": r.status.value,
                    "metrics": r.metrics,
                }
                for r in readings
            ]
            stmt = insert(TelemetryReadingRow).values(values)
            stmt = stmt.on_conflict_do_update(
                index_elements=["device_id", "recorded_at"],
                set_={
                    "family": stmt.excluded.family,
                    "zone_id": stmt.excluded.zone_id,
                    "status": stmt.excluded.status,
                    "metrics": stmt.excluded.metrics,
                },
            )
            async with self.session_factory() as session:
                await session.execute(stmt)
                await session.commit()

        return len(readings)

    async def get_history(
        self,
        device_id: str,
        window: TimeWindow = "15m",
        limit: int = 240,
    ) -> TelemetryHistoryResponse:
        """Return chronological telemetry points for a device within the requested window."""
        delta = WINDOW_DELTAS[window]

        if self.session_factory is not None:
            async with self.session_factory() as session:
                latest_ts_stmt = select(func.max(TelemetryReadingRow.recorded_at)).where(
                    TelemetryReadingRow.device_id == device_id
                )
                latest_ts = await session.scalar(latest_ts_stmt)
                if latest_ts is None:
                    return TelemetryHistoryResponse(
                        device_id=device_id,
                        window=window,
                        point_count=0,
                        points=[],
                    )

                cutoff = latest_ts - delta
                rows_stmt = (
                    select(TelemetryReadingRow)
                    .where(
                        TelemetryReadingRow.device_id == device_id,
                        TelemetryReadingRow.recorded_at >= cutoff,
                    )
                    .order_by(TelemetryReadingRow.recorded_at.desc())
                    .limit(limit)
                )
                rows = list((await session.scalars(rows_stmt)).all())

            rows.reverse()
            points = [
                TelemetryPoint(
                    recorded_at=row.recorded_at,
                    status=DeviceStatus(row.status),
                    metrics=dict(row.metrics),
                )
                for row in rows
            ]
            last_row = rows[-1] if rows else None
            return TelemetryHistoryResponse(
                device_id=device_id,
                family=DeviceFamily(last_row.family) if last_row else None,
                zone_id=last_row.zone_id if last_row else None,
                window=window,
                point_count=len(points),
                points=points,
            )

        buffered = list(self.ring_buffer.get(device_id, ()))
        if not buffered:
            return TelemetryHistoryResponse(
                device_id=device_id,
                window=window,
                point_count=0,
                points=[],
            )

        latest_ts = max(r.recorded_at for r in buffered)
        cutoff = latest_ts - delta
        filtered = [r for r in buffered if r.recorded_at >= cutoff][-limit:]
        points = [
            TelemetryPoint(
                recorded_at=r.recorded_at,
                status=r.status,
                metrics=dict(r.metrics),
            )
            for r in filtered
        ]
        last_reading = filtered[-1] if filtered else None
        return TelemetryHistoryResponse(
            device_id=device_id,
            family=last_reading.family if last_reading else None,
            zone_id=last_reading.zone_id if last_reading else None,
            window=window,
            point_count=len(points),
            points=points,
        )

    async def get_summary(
        self,
        allowed_zones: set[str] | None = None,
    ) -> TelemetrySummaryResponse:
        """Compute fleet-wide KPIs from latest shadows and persisted reading count."""
        all_readings = list(self.latest.values())
        readings = (
            [r for r in all_readings if r.zone_id in allowed_zones]
            if allowed_zones is not None
            else all_readings
        )
        online_count = sum(1 for r in readings if r.status == DeviceStatus.ONLINE)
        fault_count = sum(1 for r in readings if r.status == DeviceStatus.FAULT)
        offline_count = sum(1 for r in readings if r.status == DeviceStatus.OFFLINE)

        active_flow = round(
            sum(
                r.metrics.get("flow_l_min", 0.0)
                for r in readings
                if r.family == DeviceFamily.IRRIGATION
            ),
            2,
        )

        cistern = self.latest.get("cistern-01")
        if cistern is not None and (allowed_zones is None or cistern.zone_id in allowed_zones):
            cistern_level = cistern.metrics.get("level_pct")
        else:
            cistern_level = None

        soil_moistures = [
            r.metrics["moisture_pct"]
            for r in readings
            if r.family == DeviceFamily.SOIL and "moisture_pct" in r.metrics
        ]
        avg_soil = (
            round(sum(soil_moistures) / len(soil_moistures), 2)
            if soil_moistures
            else None
        )

        gh_temps = [
            r.metrics["temp_c"]
            for r in readings
            if r.family == DeviceFamily.GREENHOUSE and "temp_c" in r.metrics
        ]
        gh_temp = round(gh_temps[0], 2) if gh_temps else None

        if self.session_factory is not None:
            async with self.session_factory() as session:
                total_stored = int(
                    await session.scalar(select(func.count()).select_from(TelemetryReadingRow))
                    or 0
                )
        else:
            total_stored = sum(len(buf) for buf in self.ring_buffer.values())

        return TelemetrySummaryResponse(
            total_devices=len(readings),
            online_devices=online_count,
            fault_devices=fault_count,
            offline_devices=offline_count,
            total_readings_stored=total_stored,
            active_flow_l_min=active_flow,
            cistern_level_pct=cistern_level,
            avg_soil_moisture_pct=avg_soil,
            greenhouse_temp_c=gh_temp,
            last_ingest_at=self.last_ingest_at,
        )
