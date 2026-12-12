"""Tests for JWT authentication, Argon2 login, demo login, and RBAC matrix."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from tests.conftest import get_auth_headers


def test_login_demo_login_and_missing_token_rejected() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/telemetry/latest").status_code == 401
        assert client.get("/api/v1/auth/me").status_code == 401

        bad = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@agripulse.local", "password": "wrong-password"},
        )
        assert bad.status_code == 401

        ok = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@agripulse.local", "password": "admin123"},
        )
        assert ok.status_code == 200
        body = ok.json()
        assert body["token_type"] == "bearer"
        assert body["user"]["role"] == "admin"

        me = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        assert me.status_code == 200
        assert me.json()["email"] == "admin@agripulse.local"


def test_rbac_matrix_and_field_operator_zone_scoping() -> None:
    ingest_headers = {"X-Device-API-Key": settings.ingest_api_key}

    with TestClient(app) as client:
        async def spy_dispatch(
            device_id: str, action: str, value: bool | float | str | None
        ) -> tuple[str, str]:
            return "ACKED", f"Dispatched {action} to {device_id}"

        app.state.rules_engine.command_dispatcher = spy_dispatch

        now = datetime.now(UTC).isoformat()
        client.post(
            "/api/v1/ingest/telemetry",
            json={
                "readings": [
                    {
                        "device_id": "soil-north-01",
                        "family": "soil",
                        "zone_id": "field-north",
                        "recorded_at": now,
                        "status": "online",
                        "metrics": {"moisture_pct": 33.0},
                    },
                    {
                        "device_id": "cistern-01",
                        "family": "storage",
                        "zone_id": "utilities",
                        "recorded_at": now,
                        "status": "online",
                        "metrics": {"level_pct": 78.0},
                    },
                ]
            },
            headers=ingest_headers,
        )

        admin_h = get_auth_headers(client, "admin")
        agro_h = get_auth_headers(client, "agronomist")
        oper_h = get_auth_headers(client, "field_operator")

        # User directory: admin only
        assert client.get("/api/v1/users", headers=admin_h).status_code == 200
        assert client.get("/api/v1/users", headers=agro_h).status_code == 403
        assert client.get("/api/v1/users", headers=oper_h).status_code == 403

        # Analytics & exports: admin + agronomist only
        assert (
            client.get("/api/v1/analytics/overview", headers=agro_h).status_code == 200
        )
        assert (
            client.get("/api/v1/reports/export.csv", headers=agro_h).status_code == 200
        )
        assert (
            client.get("/api/v1/analytics/overview", headers=oper_h).status_code == 403
        )
        assert (
            client.get("/api/v1/reports/export.csv", headers=oper_h).status_code == 403
        )

        # Rules mutation: admin + agronomist only
        rule_payload = {
            "name": "RBAC Test Rule",
            "source_device_id": "soil-north-01",
            "metric": "moisture_pct",
            "operator": "<",
            "threshold": 20.0,
            "cooldown_seconds": 60,
            "severity": "info",
        }
        assert (
            client.post("/api/v1/rules", json=rule_payload, headers=oper_h).status_code
            == 403
        )
        assert (
            client.post("/api/v1/rules", json=rule_payload, headers=agro_h).status_code
            == 201
        )

        # Manual device commands: admin + field_operator (assigned zones only)
        assert (
            client.post(
                "/api/v1/devices/irrig-north-01/commands",
                json={"action": "open_valve"},
                headers=agro_h,
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/devices/irrig-north-01/commands",
                json={"action": "open_valve"},
                headers=oper_h,
            ).status_code
            == 200
        )
        # Operator is NOT assigned to 'utilities'
        assert (
            client.post(
                "/api/v1/devices/cistern-01/commands",
                json={"action": "inspect"},
                headers=oper_h,
            ).status_code
            == 403
        )

        # Field operator telemetry is scoped to assigned zones (excludes 'utilities')
        oper_latest = client.get("/api/v1/telemetry/latest", headers=oper_h).json()
        assert "soil-north-01" in oper_latest
        assert "cistern-01" not in oper_latest

        assert (
            client.get(
                "/api/v1/telemetry/history",
                params={"device_id": "cistern-01", "window": "15m"},
                headers=oper_h,
            ).status_code
            == 403
        )

        # Simulator clock & fault controls: admin only
        for non_admin_h in (agro_h, oper_h):
            assert client.get("/api/v1/sim/clock", headers=non_admin_h).status_code == 403
            assert (
                client.patch(
                    "/api/v1/sim/clock",
                    json={"time_scale": 10.0},
                    headers=non_admin_h,
                ).status_code
                == 403
            )
            assert (
                client.post(
                    "/api/v1/sim/faults",
                    json={
                        "fault_type": "heatwave",
                        "target_id": "farm",
                        "active": True,
                    },
                    headers=non_admin_h,
                ).status_code
                == 403
            )
