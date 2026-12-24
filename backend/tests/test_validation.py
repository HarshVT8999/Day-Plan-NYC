from datetime import datetime, timedelta, timezone

import pytest

from app.domain.errors import DomainError
from app.domain.models import Location, ReplanRequest, StopKind
from app.domain.planner import plan_day
from app.domain.validation import validate_day_request, validate_replan_request
from app.providers.fake import FakeProvider
from tests.factories import day_request, flexible_stop, fixed_stop, instant, location


def test_valid_day_passes() -> None:
    validate_day_request(
        day_request([fixed_stop("client", "Client", 10), flexible_stop("rx", "Pharmacy")])
    )


def test_missing_start_coordinates() -> None:
    request = day_request()
    request.start_location = Location(label="Home", address="Home address")
    with pytest.raises(DomainError) as exc:
        validate_day_request(request)
    assert exc.value.code == "MISSING_COORDINATES"


def test_missing_stop_coordinates() -> None:
    stop = flexible_stop("rx", "Pharmacy")
    stop.location = Location(label="Pharmacy", address="Pharmacy address")
    with pytest.raises(DomainError) as exc:
        validate_day_request(day_request([stop]))
    assert exc.value.code == "MISSING_COORDINATES"


def test_rejects_more_than_twelve_stops() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", lat=40.7 + index / 1000)
        for index in range(8)
    ]
    stops.extend(
        fixed_stop(f"fixed-{index}", f"Fixed {index}", 9 + index, lat=40.8 + index / 1000)
        for index in range(5)
    )
    with pytest.raises(DomainError) as exc:
        validate_day_request(day_request(stops))
    assert exc.value.code == "LIMIT_EXCEEDED"
    assert "12 stops" in exc.value.message


def test_rejects_more_than_eight_flexible_stops() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", lat=40.7 + index / 1000)
        for index in range(9)
    ]
    with pytest.raises(DomainError) as exc:
        validate_day_request(day_request(stops))
    assert exc.value.code == "LIMIT_EXCEEDED"
    assert "flexible" in exc.value.message


def test_rejects_duplicate_stop_ids() -> None:
    stops = [
        flexible_stop("same", "One", lat=40.71),
        flexible_stop("same", "Two", lat=40.72),
    ]
    with pytest.raises(DomainError) as exc:
        validate_day_request(day_request(stops))
    assert exc.value.code == "VALIDATION_ERROR"


def test_rejects_end_before_start() -> None:
    request = day_request()
    request.end_time = instant(7)
    with pytest.raises(DomainError) as exc:
        validate_day_request(request)
    assert exc.value.code == "VALIDATION_ERROR"


def test_rejects_end_time_on_next_local_day() -> None:
    request = day_request()
    request.end_time = datetime(2026, 12, 24, 0, 30, tzinfo=timezone(timedelta(hours=-5)))
    with pytest.raises(DomainError) as exc:
        validate_day_request(request)
    assert exc.value.code == "MIDNIGHT_CROSSING"


def test_rejects_fixed_start_on_another_local_day() -> None:
    stop = fixed_stop("client", "Client", 10)
    stop.fixed_start = datetime(2026, 12, 24, 10, 0, tzinfo=timezone(timedelta(hours=-5)))
    with pytest.raises(DomainError) as exc:
        validate_day_request(day_request([stop]))
    assert exc.value.code == "MIDNIGHT_CROSSING"


def test_rejects_start_time_on_another_local_day() -> None:
    request = day_request()
    request.start_time = datetime(2026, 12, 22, 23, 30, tzinfo=timezone(timedelta(hours=-5)))
    with pytest.raises(DomainError) as exc:
        validate_day_request(request)
    assert exc.value.code == "MIDNIGHT_CROSSING"


def test_replan_rejects_now_on_another_local_day() -> None:
    day = day_request([flexible_stop("rx", "Pharmacy")])
    previous = plan_day(day, FakeProvider())
    request = ReplanRequest(
        day=day,
        current_location=location("Home", lat=40.7000, lng=-74.0100),
        now=datetime(2026, 12, 24, 8, 0, tzinfo=timezone(timedelta(hours=-5))),
        previous_plan=previous,
    )
    with pytest.raises(DomainError) as exc:
        validate_replan_request(request)
    assert exc.value.code == "MIDNIGHT_CROSSING"


def test_twelve_stops_with_eight_flexible_is_allowed() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", lat=40.7 + index / 1000)
        for index in range(8)
    ]
    stops.extend(
        [
            fixed_stop("fixed-1", "Fixed 1", 9, lat=40.81),
            fixed_stop("fixed-2", "Fixed 2", 11, lat=40.82),
            fixed_stop("fixed-3", "Fixed 3", 13, lat=40.83),
            fixed_stop("fixed-4", "Fixed 4", 15, lat=40.84),
        ]
    )
    request = day_request(stops)
    assert sum(1 for stop in request.stops if stop.kind is StopKind.FLEXIBLE) == 8
    validate_day_request(request)
