from __future__ import annotations

import os
from typing import Protocol

import httpx
from pydantic import BaseModel

from app.domain.errors import DomainError
from app.providers.factory import active_provider_name

AUTOCOMPLETE_URL = "https://maps.googleapis.com/maps/api/place/autocomplete/json"
DETAILS_URL = "https://maps.googleapis.com/maps/api/place/details/json"
GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
MAX_RESULTS = 5
NYC_NEAR = "40.7580,-73.9855"
NYC_SOUTH = 40.49
NYC_NORTH = 40.92
NYC_WEST = -74.26
NYC_EAST = -73.70

FAKE_PLACES: tuple[dict[str, str | float], ...] = (
    {"place_id": "fake-home", "name": "Home", "address": "12 Oak Street, New York, NY", "lat": 40.7, "lng": -74.01},
    {
        "place_id": "fake-penn",
        "name": "Penn Station",
        "address": "New York, NY 10119",
        "lat": 40.7506,
        "lng": -73.9935,
    },
    {
        "place_id": "fake-cvs",
        "name": "CVS",
        "address": "222 E 34th St, New York, NY",
        "lat": 40.7447,
        "lng": -73.9780,
    },
    {
        "place_id": "fake-coffee",
        "name": "Coffee shop",
        "address": "50 Broadway, New York, NY",
        "lat": 40.7074,
        "lng": -74.0113,
    },
    {
        "place_id": "fake-pharmacy",
        "name": "Pharmacy",
        "address": "88 Market Street",
        "lat": 40.73,
        "lng": -73.99,
    },
    {
        "place_id": "fake-client",
        "name": "Client office",
        "address": "200 Park Avenue",
        "lat": 40.75,
        "lng": -73.98,
    },
    {
        "place_id": "fake-grocery",
        "name": "Grocery",
        "address": "45 Pine Street",
        "lat": 40.72,
        "lng": -74.00,
    },
    {"place_id": "fake-bank", "name": "Bank", "address": "9 Broad Street", "lat": 40.71, "lng": -74.015},
    {
        "place_id": "fake-clinic",
        "name": "Clinic",
        "address": "310 2nd Avenue",
        "lat": 40.74,
        "lng": -73.985,
    },
    {
        "place_id": "fake-post",
        "name": "Post office",
        "address": "1 Main Street",
        "lat": 40.715,
        "lng": -74.005,
    },
    {
        "place_id": "fake-hardware",
        "name": "Hardware",
        "address": "77 5th Street",
        "lat": 40.735,
        "lng": -73.995,
    },
)


class PlaceHit(BaseModel):
    place_id: str
    name: str
    address: str
    lat: float
    lng: float


class HttpGetter(Protocol):
    def get(self, url: str, params: dict[str, str]) -> httpx.Response: ...


class HttpxGetter:
    def __init__(self) -> None:
        self._client = httpx.Client(timeout=10.0)

    def get(self, url: str, params: dict[str, str]) -> httpx.Response:
        return self._client.get(url, params=params)


def search_places(
    query: str,
    near: str | None = None,
    session: str | None = None,
    client: HttpGetter | None = None,
) -> list[PlaceHit]:
    needle = query.strip()
    if not needle:
        return []
    key = os.environ.get("GOOGLE_MAPS_SERVER_KEY", "").strip()
    getter: HttpGetter
    if client is None:
        getter = HttpxGetter()
    else:
        getter = client
    if active_provider_name() == "google" and key:
        try:
            hits = _google_search(needle, near or NYC_NEAR, session, key, getter)
            nyc_hits = [hit for hit in hits if _is_nyc_place(hit.lat, hit.lng, hit.address)]
            if nyc_hits:
                return nyc_hits[:MAX_RESULTS]
        except (DomainError, httpx.HTTPError, ValueError, KeyError, TypeError):
            pass
    return _fake_search(needle)


def _in_nyc(lat: float, lng: float) -> bool:
    return NYC_SOUTH <= lat <= NYC_NORTH and NYC_WEST <= lng <= NYC_EAST


def _is_nyc_place(lat: float, lng: float, address: str) -> bool:
    if not _in_nyc(lat, lng):
        return False
    folded = address.casefold()
    return ", nj" not in folded and "new jersey" not in folded


def _fake_search(query: str) -> list[PlaceHit]:
    needle = query.casefold()
    hits: list[PlaceHit] = []
    for place in FAKE_PLACES:
        haystack = f"{place['name']} {place['address']}".casefold()
        lat = float(place["lat"])
        lng = float(place["lng"])
        if needle in haystack and _is_nyc_place(lat, lng, str(place["address"])):
            hits.append(PlaceHit.model_validate(place))
        if len(hits) == MAX_RESULTS:
            break
    return hits


def _google_search(
    query: str,
    near: str | None,
    session: str | None,
    key: str,
    client: HttpGetter,
) -> list[PlaceHit]:
    params = {
        "input": query,
        "key": key,
        "components": "country:us",
        "location": near or NYC_NEAR,
        "radius": "40000",
    }
    if session:
        params["sessiontoken"] = session
    response = client.get(AUTOCOMPLETE_URL, params=params)
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict):
        raise DomainError("PROVIDER_FAILURE", "Place search failed.")
    status = payload.get("status")
    if status not in {"OK", "ZERO_RESULTS"}:
        return _google_geocode(query, key, client)
    predictions = payload.get("predictions")
    if not isinstance(predictions, list):
        return []
    hits: list[PlaceHit] = []
    for prediction in predictions[:MAX_RESULTS]:
        if not isinstance(prediction, dict):
            continue
        place_id = prediction.get("place_id")
        if not isinstance(place_id, str):
            continue
        hit = _google_details(place_id, session, key, client)
        if hit is not None and _is_nyc_place(hit.lat, hit.lng, hit.address):
            hits.append(hit)
    if hits:
        return hits
    return _google_geocode(query, key, client)


def _google_details(
    place_id: str,
    session: str | None,
    key: str,
    client: HttpGetter,
) -> PlaceHit | None:
    params = {
        "place_id": place_id,
        "fields": "name,formatted_address,geometry",
        "key": key,
    }
    if session:
        params["sessiontoken"] = session
    response = client.get(DETAILS_URL, params=params)
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or payload.get("status") != "OK":
        return None
    result = payload.get("result")
    if not isinstance(result, dict):
        return None
    geometry = result.get("geometry")
    location = geometry.get("location") if isinstance(geometry, dict) else None
    if not isinstance(location, dict):
        return None
    lat = location.get("lat")
    lng = location.get("lng")
    if not isinstance(lat, int | float) or not isinstance(lng, int | float):
        return None
    name = result.get("name")
    address = result.get("formatted_address")
    return PlaceHit(
        place_id=place_id,
        name=name if isinstance(name, str) and name else str(address or place_id),
        address=address if isinstance(address, str) else "",
        lat=float(lat),
        lng=float(lng),
    )


def _google_geocode(query: str, key: str, client: HttpGetter) -> list[PlaceHit]:
    response = client.get(
        GEOCODE_URL,
        params={
            "address": query,
            "key": key,
            "components": "country:US",
            "bounds": "40.49,-74.26|40.92,-73.70",
        },
    )
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or payload.get("status") not in {"OK", "ZERO_RESULTS"}:
        return []
    results = payload.get("results")
    if not isinstance(results, list):
        return []
    hits: list[PlaceHit] = []
    for result in results[:MAX_RESULTS]:
        if not isinstance(result, dict):
            continue
        geometry = result.get("geometry")
        location = geometry.get("location") if isinstance(geometry, dict) else None
        if not isinstance(location, dict):
            continue
        lat = location.get("lat")
        lng = location.get("lng")
        address = result.get("formatted_address")
        place_id = result.get("place_id")
        if not isinstance(lat, int | float) or not isinstance(lng, int | float):
            continue
        formatted = address if isinstance(address, str) else query
        if not _is_nyc_place(float(lat), float(lng), formatted):
            continue
        hits.append(
            PlaceHit(
                place_id=place_id if isinstance(place_id, str) else f"geocode-{len(hits)}",
                name=str(address or query),
                address=formatted,
                lat=float(lat),
                lng=float(lng),
            )
        )
    return hits
