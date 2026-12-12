"""Tests for IF-THEN automation rules, safety interlocks, cooldowns, and alert lifecycle."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from tests.conftest import get_auth_headers


def _attach_spy_dispatcher(calls: list[tuple[str, str, bool | float | str | None]]) -> None:
    async def spy(
        device_id: str, action: str, value: bool | float | str | None
    ) -> tuple[str, str]:
        calls.append((device_id, action, value))
        return "ACKED", f"Mocked {action} on {device_id}"

    app.state.rules_engine.command_dispatcher = spy


def test_seeded_rules_and_closed_loop_cooldown_dedup() -> None:
    headers = {"X-Device-API-Key": settings.ingest_api_key}
    dispatched: list[tuple[str, str, bool | float | str | None]] = []

    with TestClient(app) as client:
        _attach_spy_dispatcher(dispatched)
        auth_headers = get_auth_headers(client)

        rules_resp = client.get("/api/v1/rules", headers=auth_headers)
        assert rules_resp.status_code == 200
        assert len(rules_resp.json()) == 5

        now = datetime.now(UTC).isoformat()
        batch = {
            "readings": [
                {
                    "device_id": "cistern-01",
                    "family": "storage",
                    "zone_id": "utilities",
                    "recorded_at": now,
                    "status": "online",
                    "metrics": {"level_pct": 70.0},
                },
                {
                    "device_id": "soil-north-01",
                    "family": "soil",
                    "zone_id": "field-north",
                    "recorded_at": now,
                    "status": "online",
                    "metrics": {"moisture_pct": 24.0},
                },
            ]
        }

        r1 = client.post("/api/v1/ingest/telemetry", json=batch, headers=headers)
        assert r1.status_code == 200
        assert dispatched == [("irrig-north-01", "open_valve", None)]

        # Second immediate ingest should hit cooldown and NOT dispatch again or duplicate alert
        r2 = client.post("/api/v1/ingest/telemetry", json=batch, headers=headers)
        assert r2.status_code == 200
        assert len(dispatched) == 1

        alerts = client.get("/api/v1/alerts", headers=auth_headers).json()
        auto_alerts = [a for a in alerts if a["rule_id"] == "auto-irrigate-north"]
        assert len(auto_alerts) == 1
        assert auto_alerts[0]["status"] == "OPEN"


def test_cistern_dry_run_interlock_blocks_open_valve() -> None:
    headers = {"X-Device-API-Key": settings.ingest_api_key}
    dispatched: list[tuple[str, str, bool | float | str | None]] = []

    with TestClient(app) as client:
        _attach_spy_dispatcher(dispatched)
        auth_headers = get_auth_headers(client)

        # Create a rule WITHOUT explicit interlocks to verify mandatory hardware guard
        create_resp = client.post(
            "/api/v1/rules",
            headers=auth_headers,
            json={
                "name": "Force Irrigate Without Explicit Interlock",
                "source_device_id": "soil-north-01",
                "metric": "moisture_pct",
                "operator": "<",
                "threshold": 30.0,
                "target_device_id": "irrig-north-01",
                "action": "open_valve",
                "cooldown_seconds": 0,
                "severity": "info",
            },
        )
        assert create_resp.status_code == 201
        rule_id = create_resp.json()["id"]

        now = datetime.now(UTC).isoformat()
        client.post(
            "/api/v1/ingest/telemetry",
            json={
                "readings": [
                    {
                        "device_id": "cistern-01",
                        "family": "storage",
                        "zone_id": "utilities",
                        "recorded_at": now,
                        "status": "online",
                        "metrics": {"level_pct": 10.0},
                    },
                    {
                        "device_id": "soil-north-01",
                        "family": "soil",
                        "zone_id": "field-north",
                        "recorded_at": now,
                        "status": "online",
                        "metrics": {"moisture_pct": 22.0},
                    },
                ]
            },
            headers=headers,
        )

        # Command MUST NOT be dispatched while cistern < 15%
        assert dispatched == []

        alerts = client.get("/api/v1/alerts", headers=auth_headers).json()
        blocked = [a for a in alerts if a["rule_id"] == rule_id]
        assert len(blocked) == 1
        assert blocked[0]["severity"] == "critical"
        assert blocked[0]["interlock_blocked"] is True


def test_pipe_leak_alert_lifecycle_and_rule_crud_and_ws() -> None:
    headers = {"X-Device-API-Key": settings.ingest_api_key}
    dispatched: list[tuple[str, str, bool | float | str | None]] = []

    with TestClient(app) as client:
        _attach_spy_dispatcher(dispatched)
        auth_headers = get_auth_headers(client)

        with client.websocket_connect("/ws/telemetry") as ws:
            resp = client.post(
                "/api/v1/ingest/telemetry",
                json={
                    "readings": [
                        {
                            "device_id": "irrig-north-01",
                            "family": "irrigation",
                            "zone_id": "field-north",
                            "recorded_at": datetime.now(UTC).isoformat(),
                            "status": "online",
                            "metrics": {"flow_l_min": 85.0},
                        }
                    ]
                },
                headers=headers,
            )
            assert resp.status_code == 200
            assert dispatched == [("irrig-north-01", "close_valve", None)]

            events = [ws.receive_json(), ws.receive_json(), ws.receive_json()]
            event_types = {e["type"] for e in events}
            assert event_types == {"telemetry.update", "command.status", "alert.triggered"}

        alerts = client.get(
            "/api/v1/alerts",
            params={"severity": "critical"},
            headers=auth_headers,
        ).json()
        leak_alert = next(a for a in alerts if a["rule_id"] == "detect-pipe-leak")

        ack = client.post(
            f"/api/v1/alerts/{leak_alert['id']}/acknowledge",
            json={"note": "Inspecting north manifold gasket"},
            headers=auth_headers,
        )
        assert ack.status_code == 200
        assert ack.json()["status"] == "ACKNOWLEDGED"
        assert ack.json()["ack_note"] == "Inspecting north manifold gasket"

        resolved = client.post(
            f"/api/v1/alerts/{leak_alert['id']}/resolve",
            json={"note": "Replaced coupling"},
            headers=auth_headers,
        )
        assert resolved.status_code == 200
        assert resolved.json()["status"] == "RESOLVED"

        # Rule CRUD: create, patch, delete
        created = client.post(
            "/api/v1/rules",
            json={
                "name": "Temp Test Rule",
                "source_device_id": "gh-alpha-01",
                "metric": "co2_ppm",
                "operator": ">",
                "threshold": 1500.0,
                "cooldown_seconds": 60,
                "severity": "warning",
            },
            headers=auth_headers,
        )
        assert created.status_code == 201
        cid = created.json()["id"]

        patched = client.patch(
            f"/api/v1/rules/{cid}",
            json={"enabled": False},
            headers=auth_headers,
        )
        assert patched.status_code == 200
        assert patched.json()["enabled"] is False

        deleted = client.delete(f"/api/v1/rules/{cid}", headers=auth_headers)
        assert deleted.status_code == 204
