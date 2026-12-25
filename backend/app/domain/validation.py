from datetime import date, datetime

from app.domain.clock import reject_if_crosses_midnight
from app.domain.errors import DomainError
from app.domain.models import DayRequest, Location, ReplanRequest, Stop, StopKind

MAX_STOPS = 12
MAX_FLEXIBLE_STOPS = 8


def validate_day_request(day: DayRequest) -> None:
    _validate_coordinates(day.start_location, "start_location")
    for index, stop in enumerate(day.stops):
        _validate_coordinates(stop.location, f"stops[{index}].location")

    _validate_limits(day.stops)
    _validate_unique_stop_ids(day.stops)
    _validate_day_bounds(day)
    _validate_instants_on_date(day)


def validate_replan_request(request: ReplanRequest) -> None:
    validate_day_request(request.day)
    _validate_coordinates(request.current_location, "current_location")
    _validate_instant_on_date(
        request.now,
        request.day.date,
        request.day.timezone,
        "now",
    )


def _validate_coordinates(location: Location, field_name: str) -> None:
    if not location.has_coordinates():
        raise DomainError(
            "MISSING_COORDINATES",
            f"{field_name} needs a place with a resolved address.",
            details=[{"field": field_name}],
        )


def _validate_limits(stops: list[Stop]) -> None:
    if len(stops) > MAX_STOPS:
        raise DomainError(
            "LIMIT_EXCEEDED",
            f"A day can have at most {MAX_STOPS} stops.",
            details=[{"stop_count": len(stops), "max_stops": MAX_STOPS}],
        )
    flexible_count = sum(1 for stop in stops if stop.kind is StopKind.FLEXIBLE)
    if flexible_count > MAX_FLEXIBLE_STOPS:
        raise DomainError(
            "LIMIT_EXCEEDED",
            f"A day can have at most {MAX_FLEXIBLE_STOPS} flexible stops.",
            details=[
                {
                    "flexible_count": flexible_count,
                    "max_flexible_stops": MAX_FLEXIBLE_STOPS,
                }
            ],
        )


def _validate_unique_stop_ids(stops: list[Stop]) -> None:
    seen: set[str] = set()
    duplicates: list[str] = []
    for stop in stops:
        if stop.id in seen:
            duplicates.append(stop.id)
        seen.add(stop.id)
    if duplicates:
        raise DomainError(
            "VALIDATION_ERROR",
            "Stop ids must be unique within a day.",
            details=[{"duplicate_ids": duplicates}],
        )


def _validate_day_bounds(day: DayRequest) -> None:
    if day.start_time >= day.end_time:
        raise DomainError(
            "VALIDATION_ERROR",
            "start_time must be before end_time.",
        )


def _validate_instants_on_date(day: DayRequest) -> None:
    _validate_instant_on_date(day.start_time, day.date, day.timezone, "start_time")
    _validate_instant_on_date(day.end_time, day.date, day.timezone, "end_time")
    for index, stop in enumerate(day.stops):
        if stop.fixed_start is not None:
            _validate_instant_on_date(
                stop.fixed_start,
                day.date,
                day.timezone,
                f"stops[{index}].fixed_start",
            )
        if stop.window_start is not None:
            _validate_instant_on_date(
                stop.window_start,
                day.date,
                day.timezone,
                f"stops[{index}].window_start",
            )
        if stop.window_end is not None:
            _validate_instant_on_date(
                stop.window_end,
                day.date,
                day.timezone,
                f"stops[{index}].window_end",
            )


def _validate_instant_on_date(
    instant: datetime,
    day_date: date,
    timezone: str,
    field_name: str,
) -> None:
    reject_if_crosses_midnight(instant, day_date, timezone, field_name)
