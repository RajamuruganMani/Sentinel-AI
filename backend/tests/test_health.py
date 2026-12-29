import pytest
from fastapi.testclient import TestClient

import app.api.v1.health as health_module
from app.config import Settings
from app.main import app

client = TestClient(app)


def test_liveness_returns_alive() -> None:
    response = client.get("/api/v1/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "alive"}
    assert response.headers["X-Request-ID"]


def test_readiness_defaults_to_mock_and_ready() -> None:
    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "provider": "mock",
        "zero_cost_mode": True,
    }


def test_readiness_returns_503_for_non_mock_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        llm_provider="ollama",
        zero_cost_mode=True,
        ollama_base_url="http://localhost:11434",
    )
    monkeypatch.setattr(health_module, "get_settings", lambda: settings)

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
