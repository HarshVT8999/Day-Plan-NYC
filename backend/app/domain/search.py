from dataclasses import dataclass

from app.domain.models import (
    DayRequest,
    Stop,
    StopKind,
    StopPriority,
    UnscheduledReason,
    UnscheduledStop,
)
from app.domain.schedule import (
    DriveMatrix,
    LightState,
    SearchClock,
    SearchStop,
    SequenceResult,
    light_finish,
    simulate_sequence,
    try_advance,
)


@dataclass(frozen=True)
class RankedPlan:
    result: SequenceResult
    scheduled_ids: tuple[str, ...]
    unscheduled: tuple[UnscheduledStop, ...]
    rank: tuple[object, ...]


@dataclass(frozen=True)
class _BestSequence:
    stops: tuple[Stop, ...]
    rank: tuple[object, ...]


def search_best_plan(
    day: DayRequest,
    pending: list[Stop],
    matrix: DriveMatrix,
) -> RankedPlan:
    short_windows = [
        stop
        for stop in pending
        if stop.kind is StopKind.FLEXIBLE and _window_too_short(stop)
    ]
    short_ids = {stop.id for stop in short_windows}
    usable = [stop for stop in pending if stop.id not in short_ids]
    fixed = sorted(
        [stop for stop in usable if stop.kind is StopKind.FIXED],
        key=lambda stop: (stop.fixed_start or day.start_time, _input_index(pending, stop.id)),
    )
    flexible = [stop for stop in usable if stop.kind is StopKind.FLEXIBLE]
    stop_indexes = {stop.id: index + 1 for index, stop in enumerate(pending)}
    input_order = {stop.id: index for index, stop in enumerate(day.stops)}
    clock = SearchClock.from_day(day)
    search_stops = {
        stop.id: SearchStop.from_stop(stop, stop_indexes[stop.id]) for stop in pending
    }
    best: _BestSequence | None = None
    dominant: dict[tuple[int, int, int, int], tuple[float, int]] = {}
    full_mask = (1 << len(flexible)) - 1
    stop_priority = {stop.id: stop.priority for stop in pending}

    def consider(path: list[Stop], state: LightState, skipped_must: int) -> None:
        nonlocal best
        finished = light_finish(clock, state, matrix)
        if finished is None:
            return
        finish_at, drive_min = finished
        scheduled_ids = tuple(stop.id for stop in path)
        scheduled_set = set(scheduled_ids)
        must_left = 0
        optional_left = 0
        for stop in pending:
            if stop.id in scheduled_set:
                continue
            if stop_priority[stop.id] is StopPriority.MUST:
                must_left += 1
            else:
                optional_left += 1
        rank = (
            must_left,
            optional_left,
            finish_at,
            drive_min,
            tuple(input_order[stop_id] for stop_id in scheduled_ids),
        )
        if best is None or rank < best.rank:
            best = _BestSequence(stops=tuple(path), rank=rank)

    def walk(
        fixed_index: int,
        remaining_mask: int,
        path: list[Stop],
        state: LightState,
        skipped_must: int,
        skipped_fixed_mask: int,
    ) -> None:
        if best is not None and skipped_must > _rank_int(best.rank[0]):
            return
        key = (remaining_mask, fixed_index, state.location_index, skipped_fixed_mask)
        marker = (state.time, state.drive_min)
        seen = dominant.get(key)
        # Drive time is treated as independent of departure time. A traffic-aware
        # matrix would make this prune a later-but-faster arrival incorrectly.
        if seen is not None and seen <= marker:
            return
        dominant[key] = marker

        if fixed_index == len(fixed):
            consider(path, state, skipped_must)

        if fixed_index < len(fixed):
            next_fixed = fixed[fixed_index]
            advanced = try_advance(clock, search_stops[next_fixed.id], state, matrix)
            if advanced is not None:
                path.append(next_fixed)
                walk(
                    fixed_index + 1,
                    remaining_mask,
                    path,
                    advanced,
                    skipped_must,
                    skipped_fixed_mask,
                )
                path.pop()
            else:
                skipped = skipped_must + (1 if next_fixed.priority is StopPriority.MUST else 0)
                walk(
                    fixed_index + 1,
                    remaining_mask,
                    path,
                    state,
                    skipped,
                    skipped_fixed_mask | (1 << fixed_index),
                )

        mask = remaining_mask
        while mask:
            bit = mask & -mask
            index = bit.bit_length() - 1
            mask ^= bit
            stop = flexible[index]
            advanced = try_advance(clock, search_stops[stop.id], state, matrix)
            if advanced is None:
                continue
            path.append(stop)
            walk(
                fixed_index,
                remaining_mask ^ bit,
                path,
                advanced,
                skipped_must,
                skipped_fixed_mask,
            )
            path.pop()

    start = LightState(
        time=day.start_time.timestamp(),
        location_index=0,
        drive_min=0,
        late_fixed=False,
    )
    walk(0, full_mask, [], start, 0, 0)

    sequence = list(best.stops) if best is not None else []
    simulated = simulate_sequence(day, sequence, stop_indexes, matrix)
    if simulated is None:
        simulated = simulate_sequence(day, [], stop_indexes, matrix)
        sequence = []
    if simulated is None:
        simulated = SequenceResult(
            items=[],
            warnings=[],
            return_leg=None,
            total_drive_min=0,
            finish_at=day.start_time,
        )
    return _rank_candidate(pending, sequence, simulated, short_windows, input_order)


def _unscheduled(
    pending: list[Stop],
    scheduled_ids: tuple[str, ...],
    short_windows: list[Stop],
) -> list[UnscheduledStop]:
    scheduled_set = set(scheduled_ids)
    unscheduled: list[UnscheduledStop] = [
        UnscheduledStop(
            stop_id=stop.id,
            reason=UnscheduledReason.WINDOW_SHORTER_THAN_DURATION,
            message=f"{stop.title} has a window shorter than its duration.",
        )
        for stop in short_windows
    ]
    known = {item.stop_id for item in unscheduled}
    for stop in pending:
        if stop.id in scheduled_set or stop.id in known:
            continue
        reason = (
            UnscheduledReason.CONFLICTS_WITH_FIXED
            if stop.kind is StopKind.FIXED
            else UnscheduledReason.DOES_NOT_FIT
        )
        unscheduled.append(
            UnscheduledStop(
                stop_id=stop.id,
                reason=reason,
                message=f"{stop.title} does not fit in the remaining day.",
            )
        )
    return unscheduled


def _rank_candidate(
    pending: list[Stop],
    sequence: list[Stop],
    simulated: SequenceResult,
    short_windows: list[Stop],
    input_order: dict[str, int],
) -> RankedPlan:
    scheduled_ids = tuple(stop.id for stop in sequence)
    unscheduled = _unscheduled(pending, scheduled_ids, short_windows)
    rank = (
        _count_priority(unscheduled, pending, StopPriority.MUST),
        _count_priority(unscheduled, pending, StopPriority.OPTIONAL),
        simulated.finish_at,
        simulated.total_drive_min,
        tuple(input_order[stop_id] for stop_id in scheduled_ids),
    )
    return RankedPlan(
        result=simulated,
        scheduled_ids=scheduled_ids,
        unscheduled=tuple(unscheduled),
        rank=rank,
    )


def _rank_int(value: object) -> int:
    return value if isinstance(value, int) else 0


def _count_priority(
    unscheduled: list[UnscheduledStop],
    pending: list[Stop],
    priority: StopPriority,
) -> int:
    return sum(
        1
        for item in unscheduled
        if _stop_by_id(pending, item.stop_id).priority is priority
    )


def _window_too_short(stop: Stop) -> bool:
    if stop.window_start is None or stop.window_end is None:
        return False
    window_min = int((stop.window_end - stop.window_start).total_seconds() // 60)
    return window_min < stop.duration_min


def _input_index(stops: list[Stop], stop_id: str) -> int:
    for index, stop in enumerate(stops):
        if stop.id == stop_id:
            return index
    return len(stops)


def _stop_by_id(stops: list[Stop], stop_id: str) -> Stop:
    for stop in stops:
        if stop.id == stop_id:
            return stop
    raise KeyError(stop_id)
