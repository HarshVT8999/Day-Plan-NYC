from fastapi.testclient import TestClient

from app.main import create_app
from app.places import _is_nyc_place, search_places


def test_fake_place_search_filters_by_substring() -> None:
    hits = search_places("pharm")
    assert [hit.name for hit in hits] == ["Pharmacy"]
    assert hits[0].lat == 40.73


def test_fake_place_search_finds_sample_landmarks() -> None:
    assert [hit.name for hit in search_places("penn")] == ["Penn Station"]
    assert [hit.name for hit in search_places("coffee")] == ["Coffee shop"]


def test_empty_place_search_returns_nothing() -> None:
    assert search_places("  ") == []


def test_fake_place_search_stays_in_new_york() -> None:
    hits = search_places("penn")
    assert hits
    for hit in hits:
        assert 40.49 <= hit.lat <= 40.92
        assert -74.26 <= hit.lng <= -73.70
        assert ", NJ" not in hit.address


def test_newark_addresses_are_outside_nyc() -> None:
    assert _is_nyc_place(40.7506, -73.9935, "New York, NY 10119, USA")
    assert not _is_nyc_place(40.7347, -74.1648, "1 Raymond Plaza West, Newark, NJ 07102, USA")


def test_place_search_endpoint_caps_results() -> None:
    client = TestClient(create_app())
    response = client.get("/api/places/search", params={"q": "e"})
    assert response.status_code == 200
    body = response.json()
    assert 1 <= len(body) <= 5
    assert {"place_id", "name", "address", "lat", "lng"} <= set(body[0])
