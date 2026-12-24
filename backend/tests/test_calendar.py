from fastapi.testclient import TestClient
from pytest import MonkeyPatch

from app.db import connect, save_google_tokens
from app.main import create_app


def _signed_in_client() -> TestClient:
    client = TestClient(create_app(), follow_redirects=False)
    created = client.post(
        "/api/auth/register",
        json={"email": "calendar.user@gmail.com", "password": "password1"},
    )
    assert created.status_code == 200
    return client


def test_calendar_requires_google_connection() -> None:
    client = _signed_in_client()
    status = client.get("/api/calendar/status")
    assert status.status_code == 200
    assert status.json()["connected"] is False
    events = client.get("/api/calendar/events?date=2026-12-24&timezone=America/New_York")
    assert events.status_code == 401
    assert events.json()["error"]["code"] == "UNAUTHENTICATED"


def test_calendar_events_are_returned_for_connected_google_user(monkeypatch: MonkeyPatch) -> None:
    client = _signed_in_client()
    user_id = client.get("/api/auth/me").json()["id"]
    connection = connect()
    save_google_tokens(
        connection,
        user_id,
        "access",
        "refresh",
        "2099-01-01T00:00:00+00:00",
    )
    connection.close()
    monkeypatch.setattr(
        "app.api.calendar.day_events",
        lambda _token, _date, _timezone: [
            {
                "id": "evt-1",
                "title": "Client visit",
                "start_at": "2026-12-24T10:00:00-05:00",
                "end_at": "2026-12-24T11:00:00-05:00",
                "duration_min": 60,
                "location": {
                    "label": "200 Park Avenue",
                    "address": "200 Park Avenue",
                    "lat": 40.75,
                    "lng": -73.98,
                },
            }
        ],
    )
    status = client.get("/api/calendar/status")
    assert status.json()["connected"] is True
    events = client.get("/api/calendar/events?date=2026-12-24&timezone=America/New_York")
    assert events.status_code == 200
    body = events.json()
    assert body["connected"] is True
    assert body["events"][0]["title"] == "Client visit"
    assert body["events"][0]["duration_min"] == 60
