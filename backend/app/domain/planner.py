from collections.abc import Sequence

from app.domain.models import DayRequest, Location, Plan, StopStatus, TravelMode
from app.domain.schedule import DriveMatrix
from app.domain.search import search_best_plan
from app.domain.travel import TravelTimeProvider
from app.domain.validation import validate_day_request


def plan_day(day: DayRequest, provider: TravelTimeProvider) -> Plan:
    validate_day_request(day)
    pending = [stop for stop in day.stops if stop.status is not StopStatus.DONE]
    locations: list[Location] = [day.start_location, *[stop.location for stop in pending]]
    matrix = DriveMatrix(_matrix_or_empty(provider, locations, day.travel_mode))
    ranked = search_best_plan(day, pending, matrix)
    return Plan(
        items=ranked.result.items,
        return_leg=ranked.result.return_leg,
        unscheduled=list(ranked.unscheduled),
        warnings=ranked.result.warnings,
        total_drive_min=ranked.result.total_drive_min,
        finish_at=ranked.result.finish_at,
    )


def _matrix_or_empty(
    provider: TravelTimeProvider,
    locations: Sequence[Location],
    mode: TravelMode,
) -> list[list[int]]:
    if not locations:
        return []
    return provider.matrix(locations, mode)
