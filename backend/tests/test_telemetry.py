"""Telemetry history, KPI summary, and WebSocket streaming tests."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from tests.conftest import get_auth_headers


def test_telemetry_history_and_summary_endpoints() -> None:
    base_time = datetime.now(UTC) - timedelta(minutes=2)
    headers = {"X-Device-API-Key": settings.ingest_api_key}

    with TestClient(app) as client:
        for idx in range(3):
            ts = (base_time + timedelta(seconds=idx * 30)).isoformat()
            batch = {
                "readings": [
                    {
                        "device_id": "soil-north-01",
                        "family": "soil",
                        "zone_id": "field-north",
                        "recorded_at": ts,
                        "status": "online",
                        "metrics": {"moisture_pct": 31.0 + idx},
                    },
                    {
                        "device_id": "cistern-01",
                        "family": "storage",
                        "zone_id": "utilities",
                        "recorded_at": ts,
                        "status": "online",
                        "metrics": {"level_pct": 75.0 - idx, "volume_l": 15000.0},
                    },
                    {
                        "device_id": "irrig-north-01",
                        "family": "irrigation",
                        "zone_id": "field-north",
                        "recorded_at": ts,
                        "status": "online",
                        "metrics": {"flow_l_min": 45.0},
                    },
                ]
            }
            resp = client.post("/api/v1/ingest/telemetry", json=batch, headers=headers)
            assert resp.status_code == 200

        auth_headers = get_auth_headers(client)
        history_resp = client.get(
            "/api/v1/telemetry/history",
            params={"device_id": "soil-north-01", "window": "15m"},
            headers=auth_headers,
        )
        assert history_resp.status_code == 200
        history = history_resp.json()
        assert history["device_id"] == "soil-north-01"
        assert history["point_count"] == 3
        moistures = [p["metrics"]["moisture_pct"] for p in history["points"]]
        assert moistures == [31.0, 32.0, 33.0]

        summary_resp = client.get("/api/v1/telemetry/summary", headers=auth_headers)
        assert summary_resp.status_code == 200
        summary = summary_resp.json()
        assert summary["total_devices"] == 3
        assert summary["online_devices"] == 3
        assert summary["total_readings_stored"] == 9
        assert summary["active_flow_l_min"] == 45.0
        assert summary["cistern_level_pct"] == 73.0
        assert summary["avg_soil_moisture_pct"] == 33.0


def test_websocket_telemetry_streams_live_updates() -> None:
    headers = {"X-Device-API-Key": settings.ingest_api_key}
    now_iso = datetime.now(UTC).isoformat()

    with TestClient(app) as client, client.websocket_connect("/ws/telemetry") as ws:
        resp = client.post(
            "/api/v1/ingest/telemetry",
            json={
                "readings": [
                    {
                        "device_id": "gh-alpha-01",
                        "family": "greenhouse",
                        "zone_id": "greenhouse-alpha",
                        "recorded_at": now_iso,
                        "status": "online",
                        "metrics": {"temp_c": 24.5, "humidity_pct": 60.0, "co2_ppm": 510.0},
                    }
                ]
            },
            headers=headers,
        )
        assert resp.status_code == 200

        event = ws.receive_json()
        assert event["type"] == "telemetry.update"
        assert event["payload"]["readings"][0]["device_id"] == "gh-alpha-01"
        assert event["payload"]["readings"][0]["metrics"]["temp_c"] == 24.5
