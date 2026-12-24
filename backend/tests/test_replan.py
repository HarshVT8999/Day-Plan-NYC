import pytest

from app.domain.errors import DomainError
from app.domain.models import (
    DayRequest,
    Location,
    ReplanRequest,
    Stop,
    StopPriority,
    StopStatus,
    UnscheduledReason,
    WarningCode,
)
from app.domain.planner import plan_day
from app.domain.replan import replan_day
from app.providers.fake import FakeProvider
from tests.factories import day_request, flexible_stop, fixed_stop, instant, location


def _acceptance_day() -> tuple[DayRequest, Stop, Stop]:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    return day_request([pharmacy, client]), pharmacy, client


def test_replan_when_forty_five_minutes_late() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    pharmacy.status = StopStatus.DONE
    request = ReplanRequest(
        day=day,
        current_location=pharmacy.location,
        now=instant(10, 20),
        previous_plan=previous,
    )

    response = replan_day(request, FakeProvider())
    client_item = response.plan.items[0]

    assert [item.stop_id for item in response.plan.items] == ["client"]
    assert client_item.leave_by == instant(10, 20)
    assert client_item.arrive_at == instant(10, 40)
    assert client_item.start_at == instant(10, 45)
    assert client_item.late_min == 45
    assert response.changes.late[0].stop_id == "client"
    assert response.changes.late[0].late_min == 45


def test_replan_ignores_done_stops() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    pharmacy.status = StopStatus.DONE
    request = ReplanRequest(
        day=day,
        current_location=pharmacy.location,
        now=instant(8, 40),
        previous_plan=previous,
    )
    response = replan_day(request, FakeProvider())
    assert [item.stop_id for item in response.plan.items] == ["client"]


def test_replan_reports_moved_stops() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    request = ReplanRequest(
        day=day,
        current_location=location("Home", lat=40.7000, lng=-74.0100),
        now=instant(8, 30),
        previous_plan=previous,
    )
    response = replan_day(request, FakeProvider())
    moved_ids = {change.stop_id for change in response.changes.moved}
    assert "pharmacy" in moved_ids
    pharmacy_item = next(item for item in response.plan.items if item.stop_id == "pharmacy")
    assert pharmacy_item.leave_by == instant(8, 30)


def test_replan_drops_optional_before_must() -> None:
    must_stop = flexible_stop("must-errand", "Must errand", duration_min=40)
    optional_stop = flexible_stop(
        "optional-errand",
        "Optional errand",
        duration_min=40,
        priority=StopPriority.OPTIONAL,
        lat=40.7400,
    )
    day = day_request([must_stop, optional_stop])
    day.end_time = instant(11)
    previous = plan_day(day, FakeProvider())
    request = ReplanRequest(
        day=day,
        current_location=location("Home", lat=40.7000, lng=-74.0100),
        now=instant(9, 40),
        previous_plan=previous,
    )
    response = replan_day(request, FakeProvider())
    scheduled = {item.stop_id for item in response.plan.items}
    dropped = {change.stop_id for change in response.changes.dropped}
    assert "must-errand" in scheduled
    assert "optional-errand" in dropped
    assert response.changes.dropped[0].reason == UnscheduledReason.DROPPED_ON_REPLAN


def test_replan_late_fixed_stop_emits_fixed_late_warning() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    pharmacy.status = StopStatus.DONE
    request = ReplanRequest(
        day=day,
        current_location=pharmacy.location,
        now=instant(10, 20),
        previous_plan=previous,
    )
    response = replan_day(request, FakeProvider())
    assert any(warning.code == WarningCode.FIXED_LATE for warning in response.plan.warnings)


def test_replan_rejects_now_at_or_after_end_time() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    request = ReplanRequest(
        day=day,
        current_location=pharmacy.location,
        now=instant(18),
        previous_plan=previous,
    )
    with pytest.raises(DomainError) as exc:
        replan_day(request, FakeProvider())
    assert exc.value.code == "VALIDATION_ERROR"


def test_replan_rejects_missing_current_coordinates() -> None:
    day, pharmacy, _client = _acceptance_day()
    previous = plan_day(day, FakeProvider())
    request = ReplanRequest(
        day=day,
        current_location=Location(label="Now", address="Unknown"),
        now=instant(8, 30),
        previous_plan=previous,
    )
    with pytest.raises(DomainError) as exc:
        replan_day(request, FakeProvider())
    assert exc.value.code == "MISSING_COORDINATES"
