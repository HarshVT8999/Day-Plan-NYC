import time
from collections.abc import Sequence

import pytest

from app.domain.errors import DomainError
from app.domain.models import Location, StopPriority, StopStatus, TravelMode, UnscheduledReason, WarningCode
from app.domain.planner import plan_day
from app.providers.fake import FakeProvider
from tests.factories import day_request, flexible_stop, fixed_stop, instant
from tests.matrix_provider import LabelMatrixProvider


def test_acceptance_pharmacy_then_client() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    plan = plan_day(day_request([client, pharmacy]), FakeProvider())

    assert [item.stop_id for item in plan.items] == ["pharmacy", "client"]
    pharmacy_item, client_item = plan.items

    assert pharmacy_item.leave_by == instant(8)
    assert pharmacy_item.arrive_at == instant(8, 20)
    assert pharmacy_item.start_at == instant(8, 25)
    assert pharmacy_item.end_at == instant(8, 40)
    assert pharmacy_item.drive_min == 20

    assert client_item.leave_by == instant(9, 35)
    assert client_item.arrive_at == instant(9, 55)
    assert client_item.start_at == instant(10)
    assert client_item.end_at == instant(11)
    assert client_item.drive_min == 20
    assert plan.finish_at == instant(11)
    assert plan.unscheduled == []
    assert plan.return_leg is None


def test_ranking_prefers_keeping_must_stops() -> None:
    must_stop = flexible_stop("must-errand", "Must errand", duration_min=60)
    optional_stop = flexible_stop(
        "optional-errand",
        "Optional errand",
        duration_min=60,
        priority=StopPriority.OPTIONAL,
        lat=40.7400,
        lng=-73.9850,
    )
    request = day_request([optional_stop, must_stop])
    request.end_time = instant(9, 30)
    plan = plan_day(request, FakeProvider())

    assert [item.stop_id for item in plan.items] == ["must-errand"]
    assert plan.unscheduled[0].stop_id == "optional-errand"
    assert plan.unscheduled[0].reason == UnscheduledReason.DOES_NOT_FIT


def test_ranking_keeps_optional_stops_when_they_fit() -> None:
    first_optional = flexible_stop(
        "opt-a",
        "Optional A",
        duration_min=15,
        priority=StopPriority.OPTIONAL,
        lat=40.7310,
    )
    second_optional = flexible_stop(
        "opt-b",
        "Optional B",
        duration_min=15,
        priority=StopPriority.OPTIONAL,
        lat=40.7320,
    )
    plan = plan_day(day_request([first_optional, second_optional]), FakeProvider())
    assert [item.stop_id for item in plan.items] == ["opt-a", "opt-b"]
    assert plan.unscheduled == []


def test_ranking_prefers_keeping_optional_stops_after_must() -> None:
    first_optional = flexible_stop(
        "opt-a",
        "Optional A",
        duration_min=40,
        priority=StopPriority.OPTIONAL,
        lat=40.7310,
    )
    second_optional = flexible_stop(
        "opt-b",
        "Optional B",
        duration_min=40,
        priority=StopPriority.OPTIONAL,
        lat=40.7320,
    )
    request = day_request([first_optional, second_optional])
    request.end_time = instant(9, 30)
    plan = plan_day(request, FakeProvider())

    assert len(plan.items) == 1
    assert len(plan.unscheduled) == 1
    assert plan.unscheduled[0].reason == UnscheduledReason.DOES_NOT_FIT


def test_ranking_prefers_earliest_finish() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    plan = plan_day(day_request([client, pharmacy]), FakeProvider())
    assert plan.finish_at == instant(11)
    assert [item.stop_id for item in plan.items] == ["pharmacy", "client"]


def test_ranking_prefers_least_driving() -> None:
    stop_a = flexible_stop("a", "Stop A", duration_min=15, lat=40.7310)
    stop_b = flexible_stop("b", "Stop B", duration_min=15, lat=40.7320)
    client = fixed_stop("client", "Client", 12, duration_min=30, lat=40.7500)
    request = day_request([stop_b, stop_a, client])
    provider = LabelMatrixProvider(
        {
            ("Home", "Stop A"): 10,
            ("Home", "Stop B"): 40,
            ("Home", "Client"): 15,
            ("Stop A", "Stop B"): 10,
            ("Stop B", "Stop A"): 40,
            ("Stop A", "Client"): 10,
            ("Stop B", "Client"): 10,
            ("Stop A", "Home"): 10,
            ("Stop B", "Home"): 40,
            ("Client", "Stop A"): 10,
            ("Client", "Stop B"): 10,
            ("Client", "Home"): 15,
        }
    )
    plan = plan_day(request, provider)
    assert [item.stop_id for item in plan.items] == ["a", "b", "client"]
    assert plan.finish_at == instant(12, 30)
    assert plan.total_drive_min == 30


def test_ranking_falls_back_to_original_input_order() -> None:
    first = flexible_stop("first", "First", duration_min=15, lat=40.7310)
    second = flexible_stop("second", "Second", duration_min=15, lat=40.7320)
    plan = plan_day(day_request([first, second]), FakeProvider())
    assert [item.stop_id for item in plan.items] == ["first", "second"]


def test_overlapping_fixed_stops_are_reported() -> None:
    morning = fixed_stop("morning", "Morning client", 10, duration_min=60)
    overlap = fixed_stop(
        "overlap",
        "Overlapping client",
        10,
        duration_min=60,
        lat=40.7600,
        lng=-73.9700,
    )
    overlap.fixed_start = instant(10, 30)
    plan = plan_day(day_request([morning, overlap]), FakeProvider())

    assert {item.stop_id for item in plan.items} == {"morning", "overlap"}
    assert any(warning.code == WarningCode.FIXED_OVERLAP for warning in plan.warnings)


def test_unreachable_first_appointment_is_reported() -> None:
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    request = day_request([client])
    request.start_time = instant(9, 50)
    plan = plan_day(request, FakeProvider())

    assert plan.items[0].stop_id == "client"
    assert plan.items[0].late_min > 0
    assert any(warning.code == WarningCode.FIXED_UNREACHABLE for warning in plan.warnings)


def test_late_fixed_after_flexible_is_not_labeled_overlap() -> None:
    errand = flexible_stop("errand", "Errand", duration_min=90)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    plan = plan_day(day_request([errand, client]), FakeProvider())
    client_item = next(item for item in plan.items if item.stop_id == "client")
    assert client_item.late_min > 0
    assert any(warning.code == WarningCode.FIXED_LATE for warning in plan.warnings)
    assert all(warning.code != WarningCode.FIXED_OVERLAP for warning in plan.warnings)


def test_window_shorter_than_duration_is_unscheduled() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=30)
    pharmacy.window_start = instant(9)
    pharmacy.window_end = instant(9, 15)
    plan = plan_day(day_request([pharmacy]), FakeProvider())

    assert plan.items == []
    assert plan.unscheduled[0].stop_id == "pharmacy"
    assert plan.unscheduled[0].reason == UnscheduledReason.WINDOW_SHORTER_THAN_DURATION


def test_missing_coordinates_are_rejected() -> None:
    request = day_request()
    request.start_location = Location(label="Home", address="Home address")
    with pytest.raises(DomainError) as exc:
        plan_day(request, FakeProvider())
    assert exc.value.code == "MISSING_COORDINATES"


def test_plan_rejects_more_than_twelve_stops() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", lat=40.7 + index / 1000)
        for index in range(8)
    ]
    stops.extend(
        fixed_stop(f"fixed-{index}", f"Fixed {index}", 9 + index, lat=40.8 + index / 1000)
        for index in range(5)
    )
    with pytest.raises(DomainError) as exc:
        plan_day(day_request(stops), FakeProvider())
    assert exc.value.code == "LIMIT_EXCEEDED"


def test_computed_midnight_crossing_is_rejected() -> None:
    late = flexible_stop("late", "Late errand", duration_min=90)
    request = day_request([late])
    request.start_time = instant(23)
    request.end_time = instant(23, 59)
    with pytest.raises(DomainError) as exc:
        plan_day(request, FakeProvider())
    assert exc.value.code == "MIDNIGHT_CROSSING"


def test_return_home_must_finish_by_end_time() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    request = day_request([pharmacy])
    request.return_to_start = True
    request.end_time = instant(9)
    plan = plan_day(request, FakeProvider())

    assert plan.return_leg is not None
    assert plan.return_leg.arrive_at <= request.end_time
    assert plan.finish_at == plan.return_leg.arrive_at


def test_done_stops_are_ignored() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    pharmacy.status = StopStatus.DONE
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    plan = plan_day(day_request([pharmacy, client]), FakeProvider())
    assert [item.stop_id for item in plan.items] == ["client"]


def test_same_location_has_zero_drive_and_still_applies_buffer() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15, lat=40.7000, lng=-74.0100)
    plan = plan_day(day_request([pharmacy]), FakeProvider())
    item = plan.items[0]
    assert item.drive_min == 0
    assert item.arrive_at == instant(8)
    assert item.start_at == instant(8, 5)
    assert item.leave_by == instant(8)


def test_wait_before_fixed_warning_is_emitted() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    plan = plan_day(day_request([pharmacy, client]), FakeProvider())
    assert any(warning.code == WarningCode.WAIT_BEFORE_FIXED for warning in plan.warnings)


def test_window_start_delays_flexible_stop() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    pharmacy.window_start = instant(9)
    pharmacy.window_end = instant(10)
    plan = plan_day(day_request([pharmacy]), FakeProvider())
    item = plan.items[0]
    assert item.arrive_at == instant(8, 20)
    assert item.start_at == instant(9)
    assert item.end_at == instant(9, 15)


def test_return_home_at_end_time_is_tight() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    request = day_request([pharmacy])
    request.return_to_start = True
    request.end_time = instant(9)
    plan = plan_day(request, FakeProvider())
    assert plan.return_leg is not None
    assert plan.return_leg.arrive_at == instant(9)
    assert any(warning.code == WarningCode.RETURN_TIGHT for warning in plan.warnings)


def test_return_home_without_deadline_can_finish_after_end_time() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    request = day_request([pharmacy])
    request.return_to_start = True
    request.return_deadline = False
    request.end_time = instant(8, 50)
    plan = plan_day(request, FakeProvider())
    assert len(plan.items) == 1
    assert plan.return_leg is not None
    assert plan.return_leg.arrive_at > request.end_time
    assert plan.finish_at == plan.return_leg.arrive_at
    assert not any(warning.code == WarningCode.RETURN_TIGHT for warning in plan.warnings)


def test_stop_is_dropped_when_return_home_cannot_finish() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    request = day_request([pharmacy])
    request.return_to_start = True
    request.end_time = instant(8, 50)
    plan = plan_day(request, FakeProvider())
    assert plan.items == []
    assert plan.unscheduled[0].reason == UnscheduledReason.DOES_NOT_FIT


def test_fixed_stop_that_cannot_finish_is_reported() -> None:
    client = fixed_stop("client", "Client visit", 10, duration_min=60)
    request = day_request([client])
    request.end_time = instant(10, 30)
    plan = plan_day(request, FakeProvider())
    assert plan.items == []
    assert plan.unscheduled[0].stop_id == "client"
    assert plan.unscheduled[0].reason == UnscheduledReason.CONFLICTS_WITH_FIXED


def test_ranking_keeps_more_optional_stops_when_possible() -> None:
    long_optional = flexible_stop(
        "opt-c",
        "Optional C",
        duration_min=50,
        priority=StopPriority.OPTIONAL,
        lat=40.7330,
    )
    first = flexible_stop(
        "opt-a",
        "Optional A",
        duration_min=20,
        priority=StopPriority.OPTIONAL,
        lat=40.7310,
    )
    second = flexible_stop(
        "opt-b",
        "Optional B",
        duration_min=20,
        priority=StopPriority.OPTIONAL,
        lat=40.7320,
    )
    request = day_request([long_optional, first, second])
    request.end_time = instant(10, 10)
    plan = plan_day(request, FakeProvider())
    assert [item.stop_id for item in plan.items] == ["opt-a", "opt-b"]
    assert plan.unscheduled[0].stop_id == "opt-c"


def test_ranking_prefers_earliest_finish_over_input_order() -> None:
    slow = flexible_stop("slow", "Slow", duration_min=15, lat=40.7310)
    fast = flexible_stop("fast", "Fast", duration_min=15, lat=40.7320)
    request = day_request([slow, fast])
    provider = LabelMatrixProvider(
        {
            ("Home", "Slow"): 40,
            ("Home", "Fast"): 10,
            ("Slow", "Fast"): 40,
            ("Fast", "Slow"): 5,
            ("Slow", "Home"): 40,
            ("Fast", "Home"): 10,
        }
    )
    plan = plan_day(request, provider)
    assert [item.stop_id for item in plan.items] == ["fast", "slow"]
    assert plan.finish_at < instant(10)


def test_full_size_plan_finishes_under_one_second() -> None:
    stops = [
        flexible_stop(f"flex-{index}", f"Stop {index}", duration_min=10, lat=40.7 + index / 1000)
        for index in range(8)
    ]
    stops.extend(
        [
            fixed_stop("fixed-1", "Fixed 1", 11, duration_min=20, lat=40.81),
            fixed_stop("fixed-2", "Fixed 2", 13, duration_min=20, lat=40.82),
            fixed_stop("fixed-3", "Fixed 3", 15, duration_min=20, lat=40.83),
            fixed_stop("fixed-4", "Fixed 4", 16, duration_min=20, lat=40.84),
        ]
    )
    started = time.perf_counter()
    plan = plan_day(day_request(stops), FakeProvider())
    elapsed = time.perf_counter() - started
    assert elapsed < 1
    assert len(plan.items) + len(plan.unscheduled) == 12


def test_empty_day_returns_an_empty_plan() -> None:
    plan = plan_day(day_request([]), FakeProvider())
    assert plan.items == []
    assert plan.unscheduled == []
    assert plan.finish_at == instant(8)
    assert plan.total_drive_min == 0


def test_window_that_cannot_be_met_does_not_fit() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    pharmacy.window_start = instant(8)
    pharmacy.window_end = instant(8, 30)
    plan = plan_day(day_request([pharmacy]), FakeProvider())
    assert plan.items == []
    assert plan.unscheduled[0].reason == UnscheduledReason.DOES_NOT_FIT


def test_drive_minutes_round_up_from_seconds() -> None:
    class SecondsProvider:
        def matrix(
            self,
            locations: Sequence[Location],
            mode: TravelMode = TravelMode.DRIVE,
        ) -> list[list[int]]:
            del mode
            size = len(locations)
            return [[0 if row == col else 601 for col in range(size)] for row in range(size)]

    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    plan = plan_day(day_request([pharmacy]), SecondsProvider())
    assert plan.items[0].drive_min == 11
    assert plan.items[0].arrive_at == instant(8, 11)


def test_walk_mode_uses_walk_travel_times() -> None:
    pharmacy = flexible_stop("pharmacy", "Pharmacy", duration_min=15)
    request = day_request([pharmacy]).model_copy(update={"travel_mode": TravelMode.WALK})
    plan = plan_day(request, FakeProvider())
    assert plan.items[0].drive_min == 40
    assert plan.items[0].arrive_at == instant(8, 40)
