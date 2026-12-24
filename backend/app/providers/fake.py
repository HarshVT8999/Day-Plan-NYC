from collections.abc import Sequence

from app.domain.models import Location

FAKE_TRAVEL_SECONDS = 20 * 60


class FakeProvider:
    """Deterministic travel times: 20 minutes between different locations."""

    def matrix(self, locations: Sequence[Location]) -> list[list[int]]:
        keys = [_coordinate_key(location) for location in locations]
        size = len(keys)
        result: list[list[int]] = []
        for origin in range(size):
            row: list[int] = []
            for destination in range(size):
                if keys[origin] == keys[destination]:
                    row.append(0)
                else:
                    row.append(FAKE_TRAVEL_SECONDS)
            result.append(row)
        return result


def _coordinate_key(location: Location) -> tuple[float, float]:
    return location.rounded_coordinates()
