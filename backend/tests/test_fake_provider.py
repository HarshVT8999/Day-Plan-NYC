import pytest

from app.domain.models import TravelMode
from app.domain.travel import TravelTimeProvider
from app.providers.factory import active_provider_name, build_travel_time_provider
from app.providers.fake import FAKE_BIKE_SECONDS, FAKE_TRAVEL_SECONDS, FAKE_WALK_SECONDS, FakeProvider
from tests.factories import location


def test_fake_provider_satisfies_protocol() -> None:
    provider: TravelTimeProvider = FakeProvider()
    matrix = provider.matrix([location("A"), location("B", lat=40.73, lng=-73.99)])
    assert matrix[0][1] == FAKE_TRAVEL_SECONDS


def test_same_location_is_zero_seconds() -> None:
    home = location("Home", lat=40.7000004, lng=-74.0100004)
    also_home = location("Home again", lat=40.7000003, lng=-74.0100002)
    matrix = FakeProvider().matrix([home, also_home])
    assert matrix == [[0, 0], [0, 0]]


def test_different_locations_are_twenty_minutes() -> None:
    locations = [
        location("Home", lat=40.7000, lng=-74.0100),
        location("Pharmacy", lat=40.7300, lng=-73.9900),
        location("Client", lat=40.7500, lng=-73.9800),
    ]
    matrix = FakeProvider().matrix(locations)
    assert matrix == [
        [0, 1200, 1200],
        [1200, 0, 1200],
        [1200, 1200, 0],
    ]


def test_matrix_is_deterministic() -> None:
    locations = [
        location("Home", lat=40.7000, lng=-74.0100),
        location("Pharmacy", lat=40.7300, lng=-73.9900),
    ]
    first = FakeProvider().matrix(locations)
    second = FakeProvider().matrix(locations)
    assert first == second


def test_default_provider_is_fake(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TRAVEL_PROVIDER", raising=False)
    assert active_provider_name() == "fake"
    provider = build_travel_time_provider()
    assert isinstance(provider, FakeProvider)


def test_missing_coordinates_cannot_build_a_matrix() -> None:
    with pytest.raises(ValueError, match="missing coordinates"):
        FakeProvider().matrix([location("Home"), location("Unknown", lat=None, lng=None)])


def test_walk_and_bike_use_their_own_fake_times() -> None:
    locations = [
        location("Home", lat=40.7000, lng=-74.0100),
        location("Pharmacy", lat=40.7300, lng=-73.9900),
    ]
    walk = FakeProvider().matrix(locations, TravelMode.WALK)
    bike = FakeProvider().matrix(locations, TravelMode.BIKE)
    assert walk[0][1] == FAKE_WALK_SECONDS
    assert bike[0][1] == FAKE_BIKE_SECONDS
    assert walk[0][1] != FAKE_TRAVEL_SECONDS
    assert bike[0][1] != FAKE_TRAVEL_SECONDS
