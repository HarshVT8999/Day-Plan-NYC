from collections.abc import Sequence

from app.domain.models import Location, TravelMode

FAKE_TRAVEL_SECONDS = 20 * 60
FAKE_BIKE_SECONDS = 12 * 60
FAKE_WALK_SECONDS = 40 * 60

_MODE_SECONDS = {
    TravelMode.DRIVE: FAKE_TRAVEL_SECONDS,
    TravelMode.BIKE: FAKE_BIKE_SECONDS,
    TravelMode.WALK: FAKE_WALK_SECONDS,
}


class FakeProvider:
    """Deterministic travel times that change with drive, bike, or walk."""

    def matrix(
        self,
        locations: Sequence[Location],
        mode: TravelMode = TravelMode.DRIVE,
    ) -> list[list[int]]:
        seconds = _MODE_SECONDS[mode]
        keys = [_coordinate_key(location) for location in locations]
        size = len(keys)
        result: list[list[int]] = []
        for origin in range(size):
            row: list[int] = []
            for destination in range(size):
                if keys[origin] == keys[destination]:
                    row.append(0)
                else:
                    row.append(seconds)
            result.append(row)
        return result


def _coordinate_key(location: Location) -> tuple[float, float]:
    return location.rounded_coordinates()
