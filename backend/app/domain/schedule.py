from dataclasses import dataclass, field
from datetime import datetime

from app.domain.clock import add_minutes, ceil_minutes, minutes_between, reject_if_crosses_midnight
from app.domain.models import (
    DayRequest,
    PlanItem,
    ReturnLeg,
    Stop,
    StopKind,
    Warning,
    WarningCode,
)


@dataclass
class SequenceResult:
    items: list[PlanItem]
    warnings: list[Warning]
    return_leg: ReturnLeg | None
    total_drive_min: int
    finish_at: datetime
    late_fixed: bool = False


@dataclass
class Cursor:
    time: datetime
    location_index: int
    drive_min: int = 0
    items: list[PlanItem] = field(default_factory=list)
    warnings: list[Warning] = field(default_factory=list)
    previous_kind: StopKind | None = None

    def clone(self) -> "Cursor":
        return Cursor(
            time=self.time,
            location_index=self.location_index,
            drive_min=self.drive_min,
            items=list(self.items),
            warnings=list(self.warnings),
            previous_kind=self.previous_kind,
        )


class DriveMatrix:
    def __init__(self, seconds: list[list[int]]) -> None:
        self._minutes = [[ceil_minutes(value) for value in row] for row in seconds]

    def minutes(self, origin: int, destination: int) -> int:
        return self._minutes[origin][destination]


def start_cursor(day: DayRequest) -> Cursor:
    return Cursor(time=day.start_time, location_index=0)


def simulate_sequence(
    day: DayRequest,
    stops: list[Stop],
    stop_indexes: dict[str, int],
    matrix: DriveMatrix,
) -> SequenceResult | None:
    cursor = start_cursor(day)
    for stop in stops:
        placed = place_stop(day, stop, stop_indexes[stop.id], cursor, matrix)
        if not placed:
            return None
    return finalize_sequence(day, cursor, matrix)


@dataclass(frozen=True)
class LightState:
    time: datetime
    location_index: int
    drive_min: int
    late_fixed: bool


def try_advance(
    day: DayRequest,
    stop: Stop,
    location_index: int,
    state: LightState,
    matrix: DriveMatrix,
) -> LightState | None:
    drive_min = matrix.minutes(state.location_index, location_index)
    if stop.kind is StopKind.FIXED:
        if stop.fixed_start is None:
            return None
        ideal_leave = add_minutes(stop.fixed_start, -(day.buffer_min + drive_min))
        if state.time <= ideal_leave:
            leave_by = ideal_leave
            arrive_at = add_minutes(leave_by, drive_min)
            start_at = stop.fixed_start
            late = False
        else:
            leave_by = state.time
            arrive_at = add_minutes(leave_by, drive_min)
            buffered_arrival = add_minutes(arrive_at, day.buffer_min)
            start_at = buffered_arrival if buffered_arrival > stop.fixed_start else stop.fixed_start
            late = start_at > stop.fixed_start
        end_at = add_minutes(start_at, stop.duration_min)
        _reject_midnight_times(day, leave_by, arrive_at, start_at, end_at)
        if end_at > day.end_time:
            return None
        return LightState(
            time=end_at,
            location_index=location_index,
            drive_min=state.drive_min + drive_min,
            late_fixed=state.late_fixed or late,
        )

    leave_by = state.time
    arrive_at = add_minutes(leave_by, drive_min)
    start_at = add_minutes(arrive_at, day.buffer_min)
    if stop.window_start is not None and start_at < stop.window_start:
        start_at = stop.window_start
    end_at = add_minutes(start_at, stop.duration_min)
    _reject_midnight_times(day, leave_by, arrive_at, start_at, end_at)
    if stop.window_end is not None and end_at > stop.window_end:
        return None
    if end_at > day.end_time:
        return None
    return LightState(
        time=end_at,
        location_index=location_index,
        drive_min=state.drive_min + drive_min,
        late_fixed=state.late_fixed,
    )


def light_finish(
    day: DayRequest,
    state: LightState,
    matrix: DriveMatrix,
) -> tuple[datetime, int] | None:
    if not day.return_to_start:
        finish_at = state.time
        _reject_midnight_times(day, finish_at)
        return finish_at, state.drive_min
    drive_min = matrix.minutes(state.location_index, 0)
    arrive_at = add_minutes(state.time, drive_min)
    _reject_midnight_times(day, state.time, arrive_at)
    if arrive_at > day.end_time:
        return None
    return arrive_at, state.drive_min + drive_min


def place_stop(
    day: DayRequest,
    stop: Stop,
    location_index: int,
    cursor: Cursor,
    matrix: DriveMatrix,
) -> bool:
    drive_min = matrix.minutes(cursor.location_index, location_index)
    if stop.kind is StopKind.FIXED:
        placed = _place_fixed(day, stop, location_index, cursor, drive_min, cursor.previous_kind)
    else:
        placed = _place_flexible(day, stop, location_index, cursor, drive_min)
    if placed:
        cursor.previous_kind = stop.kind
    return placed


def finalize_sequence(
    day: DayRequest,
    cursor: Cursor,
    matrix: DriveMatrix,
) -> SequenceResult | None:
    finished = cursor.clone()
    return_leg = None
    finish_at = finished.items[-1].end_at if finished.items else day.start_time
    if day.return_to_start:
        return_leg = _return_home(day, finished, matrix)
        if return_leg is None:
            return None
        finish_at = return_leg.arrive_at
    return SequenceResult(
        items=finished.items,
        warnings=finished.warnings,
        return_leg=return_leg,
        total_drive_min=finished.drive_min,
        finish_at=finish_at,
        late_fixed=any(item.late_min > 0 for item in finished.items),
    )


def _place_flexible(
    day: DayRequest,
    stop: Stop,
    location_index: int,
    cursor: Cursor,
    drive_min: int,
) -> bool:
    leave_by = cursor.time
    arrive_at = add_minutes(leave_by, drive_min)
    start_at = add_minutes(arrive_at, day.buffer_min)
    if stop.window_start is not None and start_at < stop.window_start:
        start_at = stop.window_start
    end_at = add_minutes(start_at, stop.duration_min)
    _reject_midnight_times(day, leave_by, arrive_at, start_at, end_at)
    if stop.window_end is not None and end_at > stop.window_end:
        return False
    if end_at > day.end_time:
        return False
    cursor.items.append(
        PlanItem(
            stop_id=stop.id,
            leave_by=leave_by,
            arrive_at=arrive_at,
            start_at=start_at,
            end_at=end_at,
            drive_min=drive_min,
            late_min=0,
        )
    )
    cursor.time = end_at
    cursor.location_index = location_index
    cursor.drive_min += drive_min
    return True


def _place_fixed(
    day: DayRequest,
    stop: Stop,
    location_index: int,
    cursor: Cursor,
    drive_min: int,
    previous_kind: StopKind | None,
) -> bool:
    if stop.fixed_start is None:
        return False
    ideal_leave = add_minutes(stop.fixed_start, -(day.buffer_min + drive_min))
    if cursor.time <= ideal_leave:
        leave_by = ideal_leave
        arrive_at = add_minutes(leave_by, drive_min)
        start_at = stop.fixed_start
        late_min = 0
        if leave_by > cursor.time:
            cursor.warnings.append(
                Warning(
                    code=WarningCode.WAIT_BEFORE_FIXED,
                    message=f"Wait until {leave_by.isoformat()} before leaving for {stop.title}.",
                    stop_ids=[stop.id],
                )
            )
    else:
        leave_by = cursor.time
        arrive_at = add_minutes(leave_by, drive_min)
        buffered_arrival = add_minutes(arrive_at, day.buffer_min)
        start_at = buffered_arrival if buffered_arrival > stop.fixed_start else stop.fixed_start
        late_min = minutes_between(start_at, stop.fixed_start) if start_at > stop.fixed_start else 0

    end_at = add_minutes(start_at, stop.duration_min)
    _reject_midnight_times(day, leave_by, arrive_at, start_at, end_at)
    if end_at > day.end_time:
        return False

    if late_min > 0:
        if previous_kind is None:
            code = WarningCode.FIXED_UNREACHABLE
        elif previous_kind is StopKind.FIXED:
            code = WarningCode.FIXED_OVERLAP
        else:
            code = WarningCode.FIXED_LATE
        cursor.warnings.append(
            Warning(
                code=code,
                message=f"{stop.title} cannot start at {stop.fixed_start.isoformat()}.",
                stop_ids=[stop.id],
            )
        )
        cursor.warnings.append(
            Warning(
                code=WarningCode.FIXED_LATE,
                message=f"{stop.title} is late by {late_min} minutes.",
                stop_ids=[stop.id],
            )
        )

    cursor.items.append(
        PlanItem(
            stop_id=stop.id,
            leave_by=leave_by,
            arrive_at=arrive_at,
            start_at=start_at,
            end_at=end_at,
            drive_min=drive_min,
            late_min=late_min,
        )
    )
    cursor.time = end_at
    cursor.location_index = location_index
    cursor.drive_min += drive_min
    return True


def _return_home(day: DayRequest, cursor: Cursor, matrix: DriveMatrix) -> ReturnLeg | None:
    drive_min = matrix.minutes(cursor.location_index, 0)
    leave_by = cursor.time
    arrive_at = add_minutes(leave_by, drive_min)
    _reject_midnight_times(day, leave_by, arrive_at)
    if arrive_at > day.end_time:
        return None
    cursor.drive_min += drive_min
    if arrive_at == day.end_time:
        cursor.warnings.append(
            Warning(
                code=WarningCode.RETURN_TIGHT,
                message="The drive home finishes at the end of the day.",
                stop_ids=[],
            )
        )
    return ReturnLeg(leave_by=leave_by, arrive_at=arrive_at, drive_min=drive_min)


def _reject_midnight_times(day: DayRequest, *instants: datetime) -> None:
    for instant in instants:
        reject_if_crosses_midnight(instant, day.date, day.timezone, "plan")
