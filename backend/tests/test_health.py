"""Health and telemetry ingest API tests for AgriPulse backend."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from tests.conftest import get_auth_headers


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        resp = client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok", "service": "backend"}


def test_ingest_telemetry_requires_valid_api_key_and_updates_shadow() -> None:
    payload = {
        "readings": [
            {
                "device_id": "soil-north-01",
                "family": "soil",
                "zone_id": "field-north",
                "recorded_at": datetime.now(UTC).isoformat(),
                "status": "online",
                "metrics": {"moisture_pct": 33.5, "temp_c": 21.0, "ph": 6.6, "ec_ms_cm": 1.4},
            }
        ]
    }

    with TestClient(app) as client:
        unauthorized = client.post("/api/v1/ingest/telemetry", json=payload)
        assert unauthorized.status_code == 401

        wrong_key = client.post(
            "/api/v1/ingest/telemetry",
            json=payload,
            headers={"X-Device-API-Key": "wrong-key"},
        )
        assert wrong_key.status_code == 401

        ok = client.post(
            "/api/v1/ingest/telemetry",
            json=payload,
            headers={"X-Device-API-Key": settings.ingest_api_key},
        )
        assert ok.status_code == 200
        assert ok.json()["accepted"] == 1

        latest = client.get("/api/v1/telemetry/latest", headers=get_auth_headers(client))
        assert latest.status_code == 200
        data = latest.json()
        assert "soil-north-01" in data
        assert data["soil-north-01"]["metrics"]["moisture_pct"] == 33.5
