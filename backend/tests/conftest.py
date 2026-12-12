"""Shared pytest fixtures for AgriPulse backend unit tests."""

import pytest

from app.config import settings


@pytest.fixture(autouse=True)
def _disable_db_for_unit_tests(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "db_enabled", False)
