"""Shared pytest fixtures and auth helpers for AgriPulse backend unit tests."""

import pytest
from fastapi.testclient import TestClient

from app.config import settings


@pytest.fixture(autouse=True)
def _disable_db_for_unit_tests(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "db_enabled", False)


def get_auth_headers(client: TestClient, role: str = "admin") -> dict[str, str]:
    """Obtain a Bearer JWT Authorization header for a seeded demo role."""
    resp = client.post("/api/v1/auth/demo-login", json={"role": role})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
