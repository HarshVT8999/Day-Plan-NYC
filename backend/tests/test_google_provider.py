import threading
import time

import httpx
import pytest

from app.domain.errors import DomainError
from app.domain.models import Location, TravelMode
from app.providers.factory import build_travel_time_provider
from app.providers.google import GoogleRoutesProvider
from tests.factories import location


class _StubClient:
    def __init__(self, payload: object, status_code: int = 200) -> None:
        self.payload = payload
        self.status_code = status_code
        self.calls = 0
        self.last_json: dict[str, object] | None = None

    def post(self, url: str, headers: dict[str, str], json: dict[str, object]) -> httpx.Response:
        self.calls += 1
        self.last_json = json
        request = httpx.Request("POST", url, headers=headers, json=json)
        return httpx.Response(self.status_code, json=self.payload, request=request)


class _CoordClient:
    def __init__(self) -> None:
        self.calls = 0
        self._lock = threading.Lock()

    def post(self, url: str, headers: dict[str, str], json: dict[str, object]) -> httpx.Response:
        with self._lock:
            self.calls += 1
        time.sleep(0.05)
        origins = _coords(json["origins"])
        destinations = _coords(json["destinations"])
        payload = []
        for origin_index, origin in enumerate(origins):
            for destination_index, destination in enumerate(destinations):
                seconds = 0 if origin == destination else int(round(abs(origin[0] - destination[0]) * 1000))
                payload.append(
                    {
                        "originIndex": origin_index,
                        "destinationIndex": destination_index,
                        "duration": f"{seconds}s",
                        "condition": "ROUTE_EXISTS",
                    }
                )
        request = httpx.Request("POST", url, headers=headers, json=json)
        return httpx.Response(200, json=payload, request=request)


def test_google_provider_builds_matrix_from_route_elements() -> None:
    client = _StubClient(
        [
            {"originIndex": 0, "destinationIndex": 0, "duration": "0s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 0, "destinationIndex": 1, "duration": "600s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 1, "destinationIndex": 0, "duration": "720s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 1, "destinationIndex": 1, "duration": "0s", "condition": "ROUTE_EXISTS"},
        ]
    )
    provider = GoogleRoutesProvider("server-key", client=client)
    locations = [
        location("Home", lat=40.7000, lng=-74.0100),
        location("Pharmacy", lat=40.7300, lng=-73.9900),
    ]
    assert provider.matrix(locations) == [[0, 600], [720, 0]]
    assert provider.matrix(locations) == [[0, 600], [720, 0]]
    assert client.calls == 1


def test_google_provider_reuses_pair_times_across_overlapping_requests() -> None:
    client = _CoordClient()
    provider = GoogleRoutesProvider("server-key", client=client)
    home = location("Home", lat=40.7000, lng=-74.0100)
    pharmacy = location("Pharmacy", lat=40.7300, lng=-73.9900)
    office = location("Office", lat=40.7500, lng=-73.9800)
    first = provider.matrix([home, pharmacy])
    second = provider.matrix([pharmacy, home])
    assert first == [[0, 30], [30, 0]]
    assert second == [[0, 30], [30, 0]]
    third = provider.matrix([home, pharmacy, office])
    assert third[0][1] == 30
    assert third[1][0] == 30
    assert client.calls == 2


def test_google_provider_concurrent_matrices_keep_their_own_times() -> None:
    client = _CoordClient()
    provider = GoogleRoutesProvider("server-key", client=client)
    first = [
        location("A", lat=40.1000, lng=-74.0000),
        location("B", lat=40.2000, lng=-74.0000),
    ]
    second = [
        location("C", lat=41.1000, lng=-73.0000),
        location("D", lat=41.4000, lng=-73.0000),
    ]
    results: dict[str, list[list[int]]] = {}

    def run(name: str, locations: list[Location]) -> None:
        results[name] = provider.matrix(locations)

    threads = [
        threading.Thread(target=run, args=("first", first)),
        threading.Thread(target=run, args=("second", second)),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert results["first"] == [[0, 100], [100, 0]]
    assert results["second"] == [[0, 300], [300, 0]]


def test_google_provider_requests_walk_mode_without_drive_routing() -> None:
    client = _StubClient(
        [
            {"originIndex": 0, "destinationIndex": 0, "duration": "0s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 0, "destinationIndex": 1, "duration": "900s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 1, "destinationIndex": 0, "duration": "900s", "condition": "ROUTE_EXISTS"},
            {"originIndex": 1, "destinationIndex": 1, "duration": "0s", "condition": "ROUTE_EXISTS"},
        ]
    )
    provider = GoogleRoutesProvider("server-key", client=client)
    locations = [
        location("Home", lat=40.7000, lng=-74.0100),
        location("Pharmacy", lat=40.7300, lng=-73.9900),
    ]
    assert provider.matrix(locations, TravelMode.WALK) == [[0, 900], [900, 0]]
    assert client.last_json is not None
    assert client.last_json["travelMode"] == "WALK"
    assert "routingPreference" not in client.last_json


def test_google_provider_requires_a_server_key() -> None:
    with pytest.raises(DomainError) as exc:
        GoogleRoutesProvider("")
    assert exc.value.code == "PROVIDER_FAILURE"


def test_google_provider_maps_http_failure() -> None:
    client = _StubClient({"error": "nope"}, status_code=500)
    provider = GoogleRoutesProvider("server-key", client=client)
    with pytest.raises(DomainError) as exc:
        provider.matrix([location("Home"), location("Pharmacy", lat=40.73, lng=-73.99)])
    assert exc.value.code == "PROVIDER_FAILURE"


def test_factory_selects_google_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TRAVEL_PROVIDER", "google")
    monkeypatch.setenv("GOOGLE_MAPS_SERVER_KEY", "server-key")
    provider = build_travel_time_provider()
    assert isinstance(provider, GoogleRoutesProvider)


def _coords(raw: object) -> list[tuple[float, float]]:
    if not isinstance(raw, list):
        raise AssertionError("matrix request was missing waypoints")
    points: list[tuple[float, float]] = []
    for item in raw:
        if not isinstance(item, dict):
            raise AssertionError("waypoint was invalid")
        waypoint = item.get("waypoint")
        if not isinstance(waypoint, dict):
            raise AssertionError("waypoint was invalid")
        lat_lng = waypoint.get("location")
        if not isinstance(lat_lng, dict):
            raise AssertionError("waypoint was invalid")
        point = lat_lng.get("latLng")
        if not isinstance(point, dict):
            raise AssertionError("waypoint was invalid")
        points.append((float(point["latitude"]), float(point["longitude"])))
    return points
