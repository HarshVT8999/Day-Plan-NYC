from collections.abc import Sequence
from typing import Protocol

from app.domain.models import Location


class TravelTimeProvider(Protocol):
    def matrix(self, locations: Sequence[Location]) -> list[list[int]]:
        """Return drive times in seconds as [origin][destination]."""
