from collections.abc import Sequence
from typing import Protocol

from app.domain.models import Location, TravelMode


class TravelTimeProvider(Protocol):
    def matrix(
        self,
        locations: Sequence[Location],
        mode: TravelMode = TravelMode.DRIVE,
    ) -> list[list[int]]:
        """Return travel times in seconds as [origin][destination]."""
