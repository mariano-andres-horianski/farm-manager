"""Unit and API tests for the AgriPulse coupled physics simulator."""

from fastapi.testclient import TestClient

from sim.config import settings
from sim.main import app
from sim.models import CommandRequest, FaultRequest, FaultType
from sim.physics import FarmWorld


def test_irrigation_drains_cistern_and_waters_soil() -> None:
    world = FarmWorld()
    initial_cistern = world.devices["cistern-01"].metrics["volume_l"]
    initial_moisture = world.devices["soil-north-01"].metrics["moisture_pct"]

    res = world.apply_command("irrig-north-01", CommandRequest(action="open_valve"))
    assert res is not None
    assert res.status == "ACKED"

    world.step(600.0)  # 10 minutes

    assert world.devices["irrig-north-01"].metrics["flow_l_min"] > 0.0
    assert world.devices["cistern-01"].metrics["volume_l"] < initial_cistern
    assert world.devices["soil-north-01"].metrics["moisture_pct"] > initial_moisture


def test_pipe_leak_spikes_flow_and_prevents_soil_moisture_gain() -> None:
    world = FarmWorld()
    initial_moisture = world.devices["soil-north-01"].metrics["moisture_pct"]
    initial_cistern = world.devices["cistern-01"].metrics["volume_l"]

    world.apply_fault(FaultRequest(fault_type=FaultType.PIPE_LEAK, target_id="irrig-north-01"))
    world.apply_command("irrig-north-01", CommandRequest(action="open_valve"))
    world.step(300.0)  # 5 minutes

    assert world.devices["irrig-north-01"].metrics["flow_l_min"] == 85.0
    assert world.devices["cistern-01"].metrics["volume_l"] < initial_cistern
    # Only natural evaporation applies during leak, no watering gain
    assert world.devices["soil-north-01"].metrics["moisture_pct"] <= initial_moisture


def test_greenhouse_heater_raises_temperature() -> None:
    world = FarmWorld()
    initial_temp = world.devices["gh-alpha-01"].metrics["temp_c"]

    res = world.apply_command("gh-alpha-01", CommandRequest(action="set_heater", value=True))
    assert res is not None
    assert res.status == "ACKED"

    world.step(600.0)
    assert world.devices["gh-alpha-01"].metrics["temp_c"] > initial_temp


def test_simulator_api_endpoints(monkeypatch) -> None:
    monkeypatch.setattr(settings, "push_enabled", False)
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        devices = client.get("/api/v1/devices")
        assert devices.status_code == 200
        devices_data = devices.json()
        assert len(devices_data) == 5
        for device in devices_data:
            assert "lat" in device["location"]
            assert "lng" in device["location"]

        zones = client.get("/api/v1/zones")
        assert zones.status_code == 200
        zones_data = zones.json()
        assert len(zones_data) == 3
        for zone in zones_data:
            assert len(zone["polygon"]) >= 3

        cmd = client.post(
            "/api/v1/devices/irrig-north-01/commands",
            json={"action": "open_valve"},
        )
        assert cmd.status_code == 200
        assert cmd.json()["status"] == "ACKED"
        assert cmd.json()["state"]["actuators"]["valve_state"] == "OPEN"
