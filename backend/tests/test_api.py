from typing import Any

from fastapi.testclient import TestClient

from app.domain.models import StopStatus
from app.main import create_app
from tests.factories import day_request, flexible_stop, fixed_stop, instant, location


def _client() -> TestClient:
    return TestClient(create_app())


def _acceptance_payload() -> dict[str, Any]:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    payload: dict[str, Any] = day_request([pharmacy, client]).model_dump(mode="json")
    return payload


def test_plan_endpoint_returns_acceptance_timeline() -> None:
    response = _client().post("/api/plan", json=_acceptance_payload())
    assert response.status_code == 200
    body = response.json()
    assert [item["stop_id"] for item in body["items"]] == ["pharmacy", "client"]
    assert body["items"][0]["leave_by"].startswith("2026-12-23T08:00:00")
    assert body["items"][1]["leave_by"].startswith("2026-12-23T09:35:00")


def test_plan_endpoint_rejects_missing_coordinates() -> None:
    payload = _acceptance_payload()
    payload["start_location"]["lat"] = None
    payload["start_location"]["lng"] = None
    response = _client().post("/api/plan", json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "MISSING_COORDINATES"


def test_plan_endpoint_rejects_too_many_stops() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", lat=40.7 + index / 1000)
        for index in range(8)
    ]
    stops.extend(
        fixed_stop(f"fixed-{index}", f"Fixed {index}", 9 + index, lat=40.8 + index / 1000)
        for index in range(5)
    )
    response = _client().post("/api/plan", json=day_request(stops).model_dump(mode="json"))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "LIMIT_EXCEEDED"


def test_replan_endpoint_marks_client_late() -> None:
    client = _client()
    payload = _acceptance_payload()
    previous = client.post("/api/plan", json=payload).json()
    payload["stops"][0]["status"] = StopStatus.DONE.value
    response = client.post(
        "/api/replan",
        json={
            "day": payload,
            "current_location": location("Pharmacy", lat=40.7300, lng=-73.9900).model_dump(mode="json"),
            "now": instant(10, 20).isoformat(),
            "previous_plan": previous,
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["plan"]["items"][0]["late_min"] == 45
    assert body["changes"]["late"][0]["stop_id"] == "client"


def test_health_still_reports_fake_provider() -> None:
    response = _client().get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "provider": "fake"}
