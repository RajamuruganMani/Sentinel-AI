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


def test_readiness_defaults_to_mock_and_ready(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(health_module, "check_database_connectivity", lambda: True)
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
    monkeypatch.setattr(health_module, "check_database_connectivity", lambda: True)

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"


def test_readiness_returns_503_when_database_is_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(health_module, "check_database_connectivity", lambda: False)

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "provider": "mock",
        "zero_cost_mode": True,
    }


def test_openapi_groups_service_and_incident_endpoints_once() -> None:
    with TestClient(app) as test_client:
        response = test_client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    expected = {
        ("get", "/api/v1/services"): ["services"],
        ("post", "/api/v1/services"): ["services"],
        ("patch", "/api/v1/services/{service_id}"): ["services"],
        ("get", "/api/v1/incidents"): ["incidents"],
        ("post", "/api/v1/incidents"): ["incidents"],
        ("get", "/api/v1/incidents/{incident_id}"): ["incidents"],
        ("patch", "/api/v1/incidents/{incident_id}"): ["incidents"],
        ("post", "/api/v1/incidents/{incident_id}/annotations"): ["incidents"],
        ("post", "/api/v1/logs/import"): ["logs"],
        ("get", "/api/v1/ingestions/{batch_id}"): ["logs"],
        ("get", "/api/v1/logs"): ["logs"],
    }

    registered: set[tuple[str, str]] = set()
    for route in app.routes:
        methods = getattr(route, "methods", None)
        route_path = getattr(route, "path", "")
        if methods and route_path.startswith("/api/v1/"):
            for method in methods:
                key = (method.lower(), route_path)
                if key in expected:
                    assert key not in registered
                    registered.add(key)

    assert registered == set(expected)

    for (method, path), tags in expected.items():
        operation = paths[path][method]
        assert operation["tags"] == tags

    all_operations = [
        (method, path)
        for path, operations in paths.items()
        for method in operations
        if method in {"get", "post", "patch", "put", "delete", "head", "options", "trace"}
    ]
    assert len(all_operations) == 20
    assert len(set(all_operations)) == 20

    permission_text = {
        ("get", "/api/v1/services"): "Viewer",
        ("post", "/api/v1/services"): "Admin",
        ("patch", "/api/v1/services/{service_id}"): "Admin",
        ("get", "/api/v1/incidents"): "Viewer",
        ("post", "/api/v1/incidents"): "Developer",
        ("get", "/api/v1/incidents/{incident_id}"): "Viewer",
        ("patch", "/api/v1/incidents/{incident_id}"): "Developer",
        ("post", "/api/v1/incidents/{incident_id}/annotations"): "Developer",
        ("get", "/api/v1/logs"): "Viewer",
    }
    csrf_paths = {
        ("post", "/api/v1/services"),
        ("patch", "/api/v1/services/{service_id}"),
        ("post", "/api/v1/incidents"),
        ("patch", "/api/v1/incidents/{incident_id}"),
        ("post", "/api/v1/incidents/{incident_id}/annotations"),
        ("post", "/api/v1/logs/import"),
    }
    for key, role in permission_text.items():
        method, path = key
        operation = paths[path][method]
        assert role in operation["description"]

    for method, path in csrf_paths:
        operation = paths[path][method]
        parameters = operation.get("parameters", [])
        assert any(
            parameter["in"] == "header" and parameter["name"] == "X-CSRF-Token"
            for parameter in parameters
        )
        assert "403" in operation["responses"]

    for method, path in {
        ("post", "/api/v1/incidents"),
        ("post", "/api/v1/incidents/{incident_id}/annotations"),
    }:
        parameters = paths[path][method].get("parameters", [])
        assert any(
            parameter["in"] == "header" and parameter["name"] == "Idempotency-Key"
            for parameter in parameters
        )
