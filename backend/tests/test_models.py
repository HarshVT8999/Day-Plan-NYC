from datetime import datetime, timedelta

import pytest
from pydantic import ValidationError

from app.domain.models import DayRequest, Location, Stop, StopKind, StopPriority
from tests.factories import EASTERN, day_request, flexible_stop, fixed_stop, instant, location


def test_location_accepts_missing_coordinates_for_later_rejection() -> None:
    place = Location(label="Unknown", address="Somewhere", lat=None, lng=None)
    assert place.has_coordinates() is False


def test_fixed_stop_requires_fixed_start() -> None:
    with pytest.raises(ValidationError):
        Stop(
            id="client",
            title="Client",
            location=location("Client"),
            duration_min=60,
            kind=StopKind.FIXED,
            priority=StopPriority.MUST,
        )


def test_flexible_stop_rejects_fixed_start() -> None:
    with pytest.raises(ValidationError):
        Stop(
            id="pharmacy",
            title="Pharmacy",
            location=location("Pharmacy"),
            duration_min=15,
            kind=StopKind.FLEXIBLE,
            priority=StopPriority.MUST,
            fixed_start=instant(10),
        )


def test_fixed_stop_rejects_windows() -> None:
    with pytest.raises(ValidationError):
        Stop(
            id="client",
            title="Client",
            location=location("Client"),
            duration_min=60,
            kind=StopKind.FIXED,
            priority=StopPriority.MUST,
            fixed_start=instant(10),
            window_start=instant(9),
            window_end=instant(12),
        )


def test_window_start_must_precede_window_end() -> None:
    with pytest.raises(ValidationError):
        Stop(
            id="pharmacy",
            title="Pharmacy",
            location=location("Pharmacy"),
            duration_min=15,
            kind=StopKind.FLEXIBLE,
            priority=StopPriority.MUST,
            window_start=instant(12),
            window_end=instant(11),
        )


def test_naive_datetime_is_rejected() -> None:
    with pytest.raises(ValidationError):
        DayRequest(
            date=day_request().date,
            timezone="America/New_York",
            start_location=location("Home"),
            start_time=datetime(2026, 12, 23, 8, 0),
            end_time=instant(18),
            stops=[],
        )


def test_invalid_timezone_is_rejected() -> None:
    payload = day_request().model_dump()
    payload["timezone"] = "Not/A_Zone"
    with pytest.raises(ValidationError):
        DayRequest.model_validate(payload)


def test_short_window_is_valid_input() -> None:
    stop = Stop(
        id="pharmacy",
        title="Pharmacy",
        location=location("Pharmacy"),
        duration_min=30,
        kind=StopKind.FLEXIBLE,
        priority=StopPriority.MUST,
        window_start=instant(9),
        window_end=instant(9) + timedelta(minutes=15),
    )
    request = day_request([stop])
    assert request.stops[0].duration_min == 30


def test_offset_instant_is_accepted() -> None:
    request = day_request([fixed_stop("client", "Client", 10), flexible_stop("rx", "Pharmacy")])
    assert request.start_time.tzinfo == EASTERN
    assert request.stops[0].fixed_start == instant(10)
