"""TimescaleDB continuous-aggregate analytics and CSV/PDF report generation."""

from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fpdf import FPDF
from sqlalchemy import text

from app.schemas.analytics import (
    AnalyticsOverviewResponse,
    AnalyticsRange,
    HourlyRollupBucket,
    ZoneComparisonRow,
)
from app.schemas.telemetry import TelemetryReading
from app.services.rules_engine import RulesEngine
from app.services.telemetry_store import TelemetryStore

RANGE_DELTAS: dict[AnalyticsRange, timedelta] = {
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
}


def _round_opt(value: float | None, digits: int = 2) -> float | None:
    if value is None:
        return None
    return round(float(value), digits)


class AnalyticsService:
    """Queries TimescaleDB hourly continuous aggregates and exports CSV/PDF reports."""

    def __init__(self, store: TelemetryStore, rules_engine: RulesEngine) -> None:
        self.store = store
        self.rules_engine = rules_engine

    async def get_overview(
        self, range_key: AnalyticsRange = "24h"
    ) -> AnalyticsOverviewResponse:
        now = datetime.now(UTC)
        buckets = (
            await self._query_db_buckets(range_key)
            if self.store.session_factory is not None
            else self._compute_memory_buckets(range_key)
        )

        alerts = self.rules_engine.list_alerts(limit=500)
        active_alerts = sum(1 for a in alerts if a.status in ("OPEN", "ACKNOWLEDGED"))
        resolved_alerts = sum(1 for a in alerts if a.status == "RESOLVED")

        alerts_by_zone: dict[str, int] = defaultdict(int)
        for alert in alerts:
            if alert.status in ("OPEN", "ACKNOWLEDGED"):
                shadow = self.store.latest.get(alert.device_id)
                if shadow is not None:
                    alerts_by_zone[shadow.zone_id] += 1

        zone_map: dict[str, list[HourlyRollupBucket]] = defaultdict(list)
        for bucket in buckets:
            zone_map[bucket.zone_id].append(bucket)

        zones: list[ZoneComparisonRow] = []
        for zone_id, z_buckets in sorted(zone_map.items()):
            moistures = [
                b.avg_moisture_pct for b in z_buckets if b.avg_moisture_pct is not None
            ]
            temps = [b.avg_temp_c for b in z_buckets if b.avg_temp_c is not None]
            zones.append(
                ZoneComparisonRow(
                    zone_id=zone_id,
                    device_count=len({b.device_id for b in z_buckets}),
                    reading_count=sum(b.reading_count for b in z_buckets),
                    water_dispensed_l=round(sum(b.water_dispensed_l for b in z_buckets), 2),
                    estimated_energy_kwh=round(
                        sum(b.estimated_energy_kwh for b in z_buckets), 4
                    ),
                    avg_moisture_pct=_round_opt(
                        sum(moistures) / len(moistures) if moistures else None
                    ),
                    avg_temp_c=_round_opt(sum(temps) / len(temps) if temps else None),
                    open_alert_count=alerts_by_zone.get(zone_id, 0),
                )
            )

        return AnalyticsOverviewResponse(
            range=range_key,
            generated_at=now,
            total_readings=sum(b.reading_count for b in buckets),
            total_water_dispensed_l=round(sum(b.water_dispensed_l for b in buckets), 2),
            total_energy_kwh=round(sum(b.estimated_energy_kwh for b in buckets), 4),
            active_alerts=active_alerts,
            resolved_alerts=resolved_alerts,
            buckets=buckets,
            zones=zones,
        )

    async def _query_db_buckets(
        self, range_key: AnalyticsRange
    ) -> list[HourlyRollupBucket]:
        assert self.store.session_factory is not None
        delta = RANGE_DELTAS[range_key]

        async with self.store.session_factory() as session:
            max_bucket = await session.scalar(
                text("SELECT MAX(bucket) FROM telemetry_hourly")
            )
            if max_bucket is None:
                return []

            cutoff = max_bucket - delta
            rows = (
                await session.execute(
                    text(
                        """
                        SELECT
                            bucket,
                            device_id,
                            family,
                            zone_id,
                            reading_count,
                            avg_moisture_pct,
                            avg_temp_c,
                            avg_level_pct,
                            avg_flow_l_min,
                            water_dispensed_l,
                            avg_power_watts
                        FROM telemetry_hourly
                        WHERE bucket >= :cutoff
                        ORDER BY bucket ASC, device_id ASC
                        """
                    ),
                    {"cutoff": cutoff},
                )
            ).mappings().all()

        return [
            HourlyRollupBucket(
                bucket=row["bucket"],
                device_id=row["device_id"],
                family=row["family"],
                zone_id=row["zone_id"],
                reading_count=int(row["reading_count"] or 0),
                avg_moisture_pct=_round_opt(row["avg_moisture_pct"]),
                avg_temp_c=_round_opt(row["avg_temp_c"]),
                avg_level_pct=_round_opt(row["avg_level_pct"]),
                avg_flow_l_min=_round_opt(row["avg_flow_l_min"]),
                water_dispensed_l=round(max(0.0, float(row["water_dispensed_l"] or 0.0)), 2),
                estimated_energy_kwh=round(
                    max(0.0, float(row["avg_power_watts"] or 0.0)) / 1000.0, 4
                ),
            )
            for row in rows
        ]

    def _compute_memory_buckets(
        self, range_key: AnalyticsRange
    ) -> list[HourlyRollupBucket]:
        all_readings: list[TelemetryReading] = [
            r for buf in self.store.ring_buffer.values() for r in buf
        ]
        if not all_readings:
            return []

        max_ts = max(r.recorded_at for r in all_readings)
        cutoff = max_ts - RANGE_DELTAS[range_key]

        grouped: dict[tuple[datetime, str], list[TelemetryReading]] = defaultdict(list)
        for reading in all_readings:
            if reading.recorded_at >= cutoff:
                hour_bucket = reading.recorded_at.replace(minute=0, second=0, microsecond=0)
                grouped[(hour_bucket, reading.device_id)].append(reading)

        buckets: list[HourlyRollupBucket] = []
        for (hour_bucket, device_id), items in sorted(grouped.items()):
            first = items[0]
            moistures = [
                r.metrics["moisture_pct"] for r in items if "moisture_pct" in r.metrics
            ]
            temps = [r.metrics["temp_c"] for r in items if "temp_c" in r.metrics]
            levels = [r.metrics["level_pct"] for r in items if "level_pct" in r.metrics]
            flows = [r.metrics["flow_l_min"] for r in items if "flow_l_min" in r.metrics]
            totals = [r.metrics["total_liters"] for r in items if "total_liters" in r.metrics]
            powers = [r.metrics["power_watts"] for r in items if "power_watts" in r.metrics]

            water_dispensed = (max(totals) - min(totals)) if len(totals) >= 2 else (
                totals[0] if totals else 0.0
            )
            avg_power = (sum(powers) / len(powers)) if powers else 0.0

            buckets.append(
                HourlyRollupBucket(
                    bucket=hour_bucket,
                    device_id=device_id,
                    family=first.family.value,
                    zone_id=first.zone_id,
                    reading_count=len(items),
                    avg_moisture_pct=_round_opt(
                        sum(moistures) / len(moistures) if moistures else None
                    ),
                    avg_temp_c=_round_opt(sum(temps) / len(temps) if temps else None),
                    avg_level_pct=_round_opt(
                        sum(levels) / len(levels) if levels else None
                    ),
                    avg_flow_l_min=_round_opt(
                        sum(flows) / len(flows) if flows else None
                    ),
                    water_dispensed_l=round(max(0.0, water_dispensed), 2),
                    estimated_energy_kwh=round(max(0.0, avg_power) / 1000.0, 4),
                )
            )

        return buckets

    def build_csv_report(self, overview: AnalyticsOverviewResponse) -> str:
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "bucket",
                "zone_id",
                "device_id",
                "family",
                "reading_count",
                "water_dispensed_l",
                "estimated_energy_kwh",
                "avg_flow_l_min",
                "avg_moisture_pct",
                "avg_level_pct",
                "avg_temp_c",
            ]
        )
        for b in overview.buckets:
            writer.writerow(
                [
                    b.bucket.isoformat(),
                    b.zone_id,
                    b.device_id,
                    b.family,
                    b.reading_count,
                    b.water_dispensed_l,
                    b.estimated_energy_kwh,
                    "" if b.avg_flow_l_min is None else b.avg_flow_l_min,
                    "" if b.avg_moisture_pct is None else b.avg_moisture_pct,
                    "" if b.avg_level_pct is None else b.avg_level_pct,
                    "" if b.avg_temp_c is None else b.avg_temp_c,
                ]
            )
        return buf.getvalue()

    def build_pdf_report(self, overview: AnalyticsOverviewResponse) -> bytes:
        pdf = FPDF(orientation="P", unit="mm", format="A4")
        pdf.set_auto_page_break(auto=True, margin=15)
        pdf.add_page()

        # Title
        pdf.set_font("helvetica", style="B", size=16)
        pdf.cell(0, 10, text="AgriPulse Executive Operations Report", new_x="LMARGIN", new_y="NEXT")

        pdf.set_font("helvetica", size=10)
        generated_str = overview.generated_at.strftime("%Y-%m-%d %H:%M:%S UTC")
        pdf.cell(
            0,
            6,
            text=f"Window: {overview.range} | Generated: {generated_str}",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.ln(3)

        # KPI Summary
        pdf.set_font("helvetica", style="B", size=12)
        pdf.cell(0, 8, text="Fleet Summary", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("helvetica", size=10)
        summary_lines = [
            f"Readings Aggregated: {overview.total_readings}",
            f"Total Water Dispensed: {overview.total_water_dispensed_l:.2f} L",
            f"Estimated Pump Energy: {overview.total_energy_kwh:.4f} kWh",
            f"Alerts (Active / Resolved): {overview.active_alerts} / {overview.resolved_alerts}",
        ]
        for line in summary_lines:
            pdf.cell(0, 6, text=line, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(4)

        # Zone Comparison Table
        pdf.set_font("helvetica", style="B", size=12)
        pdf.cell(0, 8, text="Zone Comparison", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("helvetica", style="B", size=9)
        zone_cols = [40, 22, 24, 28, 28, 24, 24]
        zone_headers = [
            "Zone",
            "Devices",
            "Readings",
            "Water (L)",
            "Energy (kWh)",
            "Moist (%)",
            "Temp (deg C)",
        ]
        for width, header in zip(zone_cols, zone_headers, strict=True):
            pdf.cell(width, 7, text=header, border=1)
        pdf.ln()

        pdf.set_font("helvetica", size=9)
        for z in overview.zones:
            moist = "-" if z.avg_moisture_pct is None else f"{z.avg_moisture_pct:.1f}"
            temp = "-" if z.avg_temp_c is None else f"{z.avg_temp_c:.1f}"
            vals = [
                z.zone_id[:20],
                str(z.device_count),
                str(z.reading_count),
                f"{z.water_dispensed_l:.1f}",
                f"{z.estimated_energy_kwh:.4f}",
                moist,
                temp,
            ]
            for width, val in zip(zone_cols, vals, strict=True):
                pdf.cell(width, 6, text=val, border=1)
            pdf.ln()

        pdf.ln(4)

        # Recent Hourly Rollups (latest 20)
        pdf.set_font("helvetica", style="B", size=12)
        pdf.cell(0, 8, text="Recent Hourly Rollups (Latest 20)", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("helvetica", style="B", size=8)
        b_cols = [38, 34, 30, 22, 24, 22, 20]
        b_headers = ["Bucket (UTC)", "Device", "Zone", "Count", "Water (L)", "kWh", "Temp (C)"]
        for width, header in zip(b_cols, b_headers, strict=True):
            pdf.cell(width, 7, text=header, border=1)
        pdf.ln()

        pdf.set_font("helvetica", size=8)
        for b in overview.buckets[-20:]:
            temp_str = "-" if b.avg_temp_c is None else f"{b.avg_temp_c:.1f}"
            vals = [
                b.bucket.strftime("%Y-%m-%d %H:%M"),
                b.device_id[:16],
                b.zone_id[:15],
                str(b.reading_count),
                f"{b.water_dispensed_l:.1f}",
                f"{b.estimated_energy_kwh:.4f}",
                temp_str,
            ]
            for width, val in zip(b_cols, vals, strict=True):
                pdf.cell(width, 6, text=val, border=1)
            pdf.ln()

        return bytes(pdf.output())
