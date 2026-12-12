"""Tests for TimescaleDB rollup analytics and CSV/PDF report exports."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from tests.conftest import get_auth_headers


def test_analytics_overview_and_csv_pdf_exports() -> None:
    headers = {"X-Device-API-Key": settings.ingest_api_key}
    now = datetime.now(UTC).replace(minute=10, second=0, microsecond=0)
    prev_hour = now - timedelta(hours=1)

    with TestClient(app) as client:
        batches = [
            (
                prev_hour.isoformat(),
                0.0,
                1450.0,
                32.0,
                78.0,
                22.0,
            ),
            (
                (prev_hour + timedelta(minutes=15)).isoformat(),
                450.0,
                1450.0,
                34.5,
                75.8,
                23.5,
            ),
            (
                now.isoformat(),
                900.0,
                0.0,
                36.0,
                73.5,
                24.0,
            ),
        ]
        for ts, total_l, power_w, moisture, level, gh_temp in batches:
            resp = client.post(
                "/api/v1/ingest/telemetry",
                json={
                    "readings": [
                        {
                            "device_id": "irrig-north-01",
                            "family": "irrigation",
                            "zone_id": "field-north",
                            "recorded_at": ts,
                            "status": "online",
                            "metrics": {
                                "flow_l_min": 45.0 if power_w > 0 else 0.0,
                                "total_liters": total_l,
                                "power_watts": power_w,
                            },
                        },
                        {
                            "device_id": "soil-north-01",
                            "family": "soil",
                            "zone_id": "field-north",
                            "recorded_at": ts,
                            "status": "online",
                            "metrics": {"moisture_pct": moisture, "temp_c": 21.0},
                        },
                        {
                            "device_id": "cistern-01",
                            "family": "storage",
                            "zone_id": "utilities",
                            "recorded_at": ts,
                            "status": "online",
                            "metrics": {"level_pct": level, "volume_l": level * 200.0},
                        },
                        {
                            "device_id": "gh-alpha-01",
                            "family": "greenhouse",
                            "zone_id": "greenhouse-alpha",
                            "recorded_at": ts,
                            "status": "online",
                            "metrics": {"temp_c": gh_temp, "humidity_pct": 60.0},
                        },
                    ]
                },
                headers=headers,
            )
            assert resp.status_code == 200

        auth_headers = get_auth_headers(client)
        overview_resp = client.get(
            "/api/v1/analytics/overview",
            params={"range": "24h"},
            headers=auth_headers,
        )
        assert overview_resp.status_code == 200
        overview = overview_resp.json()
        assert overview["total_readings"] == 12
        assert overview["total_water_dispensed_l"] > 0.0
        assert overview["total_energy_kwh"] > 0.0
        assert len(overview["buckets"]) >= 4
        assert len(overview["zones"]) == 3

        csv_resp = client.get(
            "/api/v1/reports/export.csv",
            params={"range": "24h"},
            headers=auth_headers,
        )
        assert csv_resp.status_code == 200
        assert "text/csv" in csv_resp.headers["content-type"]
        lines = csv_resp.text.strip().splitlines()
        assert lines[0].startswith("bucket,zone_id,device_id,family,reading_count")
        assert len(lines) >= 5

        pdf_resp = client.get(
            "/api/v1/reports/export.pdf",
            params={"range": "24h"},
            headers=auth_headers,
        )
        assert pdf_resp.status_code == 200
        assert "application/pdf" in pdf_resp.headers["content-type"]
        assert pdf_resp.content.startswith(b"%PDF-")
