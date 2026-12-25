from dataclasses import dataclass, field
from datetime import date, datetime, timezone

from app.domain.clock import (
    add_minutes,
    ceil_minutes,
    day_bounds,
    minutes_between,
    reject_if_crosses_midnight,
)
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
    time: float
    location_index: int
    drive_min: int
    late_fixed: bool


@dataclass(frozen=True)
class SearchClock:
    date: date
    timezone: str
    day_start: float
    day_end: float
    end_time: float
    buffer_s: int
    return_to_start: bool
    return_deadline: bool

    @classmethod
    def from_day(cls, day: DayRequest) -> "SearchClock":
        day_start, day_end = day_bounds(day.date, day.timezone)
        return cls(
            date=day.date,
            timezone=day.timezone,
            day_start=day_start,
            day_end=day_end,
            end_time=day.end_time.timestamp(),
            buffer_s=day.buffer_min * 60,
            return_to_start=day.return_to_start,
            return_deadline=day.return_deadline,
        )

    def reject_midnight(self, *stamps: float) -> None:
        for stamp in stamps:
            if stamp < self.day_start or stamp >= self.day_end:
                reject_if_crosses_midnight(
                    datetime.fromtimestamp(stamp, tz=timezone.utc),
                    self.date,
                    self.timezone,
                    "plan",
                )


@dataclass(frozen=True)
class SearchStop:
    stop: Stop
    location_index: int
    duration_s: int
    fixed_start: float | None
    window_start: float | None
    window_end: float | None

    @classmethod
    def from_stop(cls, stop: Stop, location_index: int) -> "SearchStop":
        return cls(
            stop=stop,
            location_index=location_index,
            duration_s=stop.duration_min * 60,
            fixed_start=None if stop.fixed_start is None else stop.fixed_start.timestamp(),
            window_start=None if stop.window_start is None else stop.window_start.timestamp(),
            window_end=None if stop.window_end is None else stop.window_end.timestamp(),
        )


def try_advance(
    clock: SearchClock,
    search_stop: SearchStop,
    state: LightState,
    matrix: DriveMatrix,
) -> LightState | None:
    stop = search_stop.stop
    drive_min = matrix.minutes(state.location_index, search_stop.location_index)
    drive_s = drive_min * 60
    if stop.kind is StopKind.FIXED:
        if search_stop.fixed_start is None:
            return None
        ideal_leave = search_stop.fixed_start - clock.buffer_s - drive_s
        if state.time <= ideal_leave:
            leave_by = ideal_leave
            arrive_at = leave_by + drive_s
            start_at = search_stop.fixed_start
            late = False
        else:
            leave_by = state.time
            arrive_at = leave_by + drive_s
            buffered_arrival = arrive_at + clock.buffer_s
            start_at = (
                buffered_arrival
                if buffered_arrival > search_stop.fixed_start
                else search_stop.fixed_start
            )
            late = start_at > search_stop.fixed_start
        end_at = start_at + search_stop.duration_s
        clock.reject_midnight(leave_by, arrive_at, start_at, end_at)
        if end_at > clock.end_time:
            return None
        return LightState(
            time=end_at,
            location_index=search_stop.location_index,
            drive_min=state.drive_min + drive_min,
            late_fixed=state.late_fixed or late,
        )

    leave_by = state.time
    arrive_at = leave_by + drive_s
    start_at = arrive_at + clock.buffer_s
    if search_stop.window_start is not None and start_at < search_stop.window_start:
        start_at = search_stop.window_start
    end_at = start_at + search_stop.duration_s
    clock.reject_midnight(leave_by, arrive_at, start_at, end_at)
    if search_stop.window_end is not None and end_at > search_stop.window_end:
        return None
    if end_at > clock.end_time:
        return None
    return LightState(
        time=end_at,
        location_index=search_stop.location_index,
        drive_min=state.drive_min + drive_min,
        late_fixed=state.late_fixed,
    )


def light_finish(
    clock: SearchClock,
    state: LightState,
    matrix: DriveMatrix,
) -> tuple[float, int] | None:
    if not clock.return_to_start:
        clock.reject_midnight(state.time)
        return state.time, state.drive_min
    drive_min = matrix.minutes(state.location_index, 0)
    arrive_at = state.time + drive_min * 60
    clock.reject_midnight(state.time, arrive_at)
    if clock.return_deadline and arrive_at > clock.end_time:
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
                    message=f"Wait before leaving for {stop.title}.",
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
                message=f"{stop.title} cannot start on time.",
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
    if day.return_deadline and arrive_at > day.end_time:
        return None
    cursor.drive_min += drive_min
    if day.return_deadline and arrive_at == day.end_time:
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
