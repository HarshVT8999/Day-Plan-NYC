import httpx
import pytest

from app.domain.errors import DomainError
from app.providers.factory import build_travel_time_provider
from app.providers.google import GoogleRoutesProvider
from tests.factories import location


class _StubClient:
    def __init__(self, payload: object, status_code: int = 200) -> None:
        self.payload = payload
        self.status_code = status_code
        self.calls = 0

    def post(self, url: str, headers: dict[str, str], json: dict[str, object]) -> httpx.Response:
        self.calls += 1
        request = httpx.Request("POST", url, headers=headers, json=json)
        return httpx.Response(self.status_code, json=self.payload, request=request)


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
