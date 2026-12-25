from collections.abc import Sequence

from app.domain.models import Location, TravelMode


class LabelMatrixProvider:
    """Test-only travel times keyed by location label."""

    def __init__(self, minutes: dict[tuple[str, str], int]) -> None:
        self._seconds = {
            (origin, destination): value * 60
            for (origin, destination), value in minutes.items()
        }

    def matrix(
        self,
        locations: Sequence[Location],
        mode: TravelMode = TravelMode.DRIVE,
    ) -> list[list[int]]:
        del mode
        size = len(locations)
        result: list[list[int]] = []
        for origin in locations:
            row: list[int] = []
            for destination in locations:
                if origin.rounded_coordinates() == destination.rounded_coordinates():
                    row.append(0)
                    continue
                key = (origin.label, destination.label)
                if key not in self._seconds:
                    raise AssertionError(f"Missing test drive time for {key}")
                row.append(self._seconds[key])
            result.append(row)
        return result
