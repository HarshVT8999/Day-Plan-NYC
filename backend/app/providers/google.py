import threading
from collections.abc import Sequence
from typing import Protocol

import httpx

from app.domain.errors import DomainError
from app.domain.models import Location, TravelMode

ROUTES_MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
FIELD_MASK = "originIndex,destinationIndex,duration,condition,status"
PairKey = tuple[str, tuple[float, float], tuple[float, float]]
GOOGLE_TRAVEL_MODE = {
    TravelMode.DRIVE: "DRIVE",
    TravelMode.WALK: "WALK",
    TravelMode.BIKE: "BICYCLE",
}


class HttpPoster(Protocol):
    def post(
        self,
        url: str,
        headers: dict[str, str],
        json: dict[str, object],
    ) -> httpx.Response: ...


class GoogleRoutesProvider:
    """Travel times from Compute Route Matrix for drive, walk, or bike."""

    def __init__(
        self,
        api_key: str,
        client: HttpPoster | None = None,
    ) -> None:
        if not api_key:
            raise DomainError(
                "PROVIDER_FAILURE",
                "GOOGLE_MAPS_SERVER_KEY is required when TRAVEL_PROVIDER=google.",
            )
        self._api_key = api_key
        self._client = client or httpx.Client(timeout=20.0)
        self._lock = threading.Lock()
        self._pair_cache: dict[PairKey, int] = {}

    def matrix(
        self,
        locations: Sequence[Location],
        mode: TravelMode = TravelMode.DRIVE,
    ) -> list[list[int]]:
        keys = tuple(location.rounded_coordinates() for location in locations)
        cached = self._cached_matrix(mode, keys)
        if cached is not None:
            return cached

        size = len(locations)
        matrix = [[0 for _ in range(size)] for _ in range(size)]
        if size == 0:
            return matrix

        payload: dict[str, object] = {
            "origins": [_waypoint(location) for location in locations],
            "destinations": [_waypoint(location) for location in locations],
            "travelMode": GOOGLE_TRAVEL_MODE[mode],
        }
        if mode is TravelMode.DRIVE:
            payload["routingPreference"] = "TRAFFIC_UNAWARE"
        try:
            response = self._client.post(
                ROUTES_MATRIX_URL,
                headers={
                    "X-Goog-Api-Key": self._api_key,
                    "X-Goog-FieldMask": FIELD_MASK,
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            elements = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise DomainError(
                "PROVIDER_FAILURE",
                "Google route matrix request failed.",
            ) from exc

        if not isinstance(elements, list):
            raise DomainError("PROVIDER_FAILURE", "Google route matrix response was invalid.")

        for element in elements:
            if not isinstance(element, dict):
                raise DomainError("PROVIDER_FAILURE", "Google route matrix response was invalid.")
            origin = element.get("originIndex")
            destination = element.get("destinationIndex")
            if not isinstance(origin, int) or not isinstance(destination, int):
                raise DomainError("PROVIDER_FAILURE", "Google route matrix response was invalid.")
            if origin == destination or keys[origin] == keys[destination]:
                matrix[origin][destination] = 0
                continue
            condition = element.get("condition")
            if condition not in (None, "ROUTE_EXISTS"):
                raise DomainError(
                    "PROVIDER_FAILURE",
                    "Google could not compute a route between two stops.",
                )
            matrix[origin][destination] = _duration_seconds(element.get("duration"))

        self._store_pairs(mode, keys, matrix)
        return [row[:] for row in matrix]

    def _cached_matrix(
        self,
        mode: TravelMode,
        keys: tuple[tuple[float, float], ...],
    ) -> list[list[int]] | None:
        with self._lock:
            matrix: list[list[int]] = []
            for origin in keys:
                row: list[int] = []
                for destination in keys:
                    seconds = self._pair_cache.get((mode.value, origin, destination))
                    if seconds is None:
                        return None
                    row.append(seconds)
                matrix.append(row)
            return matrix

    def _store_pairs(
        self,
        mode: TravelMode,
        keys: tuple[tuple[float, float], ...],
        matrix: list[list[int]],
    ) -> None:
        with self._lock:
            for origin_index, origin in enumerate(keys):
                for destination_index, destination in enumerate(keys):
                    self._pair_cache[(mode.value, origin, destination)] = matrix[origin_index][
                        destination_index
                    ]


def _waypoint(location: Location) -> dict[str, object]:
    lat, lng = location.rounded_coordinates()
    return {
        "waypoint": {
            "location": {
                "latLng": {
                    "latitude": lat,
                    "longitude": lng,
                }
            }
        }
    }


def _duration_seconds(raw: object) -> int:
    if not isinstance(raw, str) or not raw.endswith("s"):
        raise DomainError("PROVIDER_FAILURE", "Google route duration was missing.")
    try:
        return int(float(raw[:-1]))
    except ValueError as exc:
        raise DomainError("PROVIDER_FAILURE", "Google route duration was invalid.") from exc
