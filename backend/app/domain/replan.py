from app.domain.models import (
    ChangeSet,
    DroppedChange,
    LateChange,
    MovedChange,
    Plan,
    ReplanRequest,
    ReplanResponse,
    StopStatus,
    UnscheduledReason,
)
from app.domain.planner import plan_day
from app.domain.travel import TravelTimeProvider
from app.domain.validation import validate_replan_request


def replan_day(request: ReplanRequest, provider: TravelTimeProvider) -> ReplanResponse:
    validate_replan_request(request)
    shifted_day = request.day.model_copy(
        update={
            "start_location": request.current_location,
            "start_time": request.now,
        }
    )
    plan = plan_day(shifted_day, provider)
    return ReplanResponse(plan=plan, changes=_diff_plans(request, plan))


def _diff_plans(request: ReplanRequest, plan: Plan) -> ChangeSet:
    previous_items = {item.stop_id: item for item in request.previous_plan.items}
    current_items = {item.stop_id: item for item in plan.items}
    previous_order = [item.stop_id for item in request.previous_plan.items]
    current_order = [item.stop_id for item in plan.items]
    done_ids = {stop.id for stop in request.day.stops if stop.status is StopStatus.DONE}
    unscheduled = {item.stop_id: item for item in plan.unscheduled}
    stops = {stop.id: stop for stop in request.day.stops}

    moved: list[MovedChange] = []
    for stop_id, current in current_items.items():
        previous = previous_items.get(stop_id)
        if previous is None:
            continue
        order_changed = _relative_order(previous_order, stop_id) != _relative_order(
            current_order, stop_id
        )
        if (
            previous.leave_by != current.leave_by
            or previous.start_at != current.start_at
            or order_changed
        ):
            moved.append(
                MovedChange(
                    stop_id=stop_id,
                    previous_leave_by=previous.leave_by,
                    new_leave_by=current.leave_by,
                    previous_start_at=previous.start_at,
                    new_start_at=current.start_at,
                )
            )

    dropped: list[DroppedChange] = []
    for stop_id, previous in previous_items.items():
        if stop_id in current_items or stop_id in done_ids:
            continue
        missed = unscheduled.get(stop_id)
        title = stops[stop_id].title if stop_id in stops else previous.stop_id
        dropped.append(
            DroppedChange(
                stop_id=stop_id,
                reason=UnscheduledReason.DROPPED_ON_REPLAN,
                message=(
                    missed.message
                    if missed is not None
                    else f"{title} was dropped during replan."
                ),
            )
        )

    late: list[LateChange] = []
    for item in plan.items:
        stop = stops.get(item.stop_id)
        if stop is None or stop.fixed_start is None or item.late_min <= 0:
            continue
        late.append(
            LateChange(
                stop_id=item.stop_id,
                late_min=item.late_min,
                fixed_start=stop.fixed_start,
                start_at=item.start_at,
            )
        )

    return ChangeSet(moved=moved, dropped=dropped, late=late)


def _relative_order(order: list[str], stop_id: str) -> int:
    try:
        return order.index(stop_id)
    except ValueError:
        return -1
