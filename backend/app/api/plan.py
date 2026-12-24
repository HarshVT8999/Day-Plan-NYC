from fastapi import APIRouter, Request

from app.domain.errors import DomainError
from app.domain.models import DayRequest, Plan, ReplanRequest, ReplanResponse
from app.domain.planner import plan_day
from app.domain.replan import replan_day
from app.domain.travel import TravelTimeProvider

router = APIRouter()


def _provider(request: Request) -> TravelTimeProvider:
    provider = request.app.state.travel_time_provider
    if not hasattr(provider, "matrix"):
        raise DomainError("PROVIDER_FAILURE", "Travel time provider is not configured.")
    return provider  # type: ignore[no-any-return]


@router.post("/plan", response_model=Plan)
def create_plan(payload: DayRequest, request: Request) -> Plan:
    try:
        return plan_day(payload, _provider(request))
    except DomainError:
        raise
    except Exception as exc:
        raise DomainError("PROVIDER_FAILURE", "Travel times could not be calculated.") from exc


@router.post("/replan", response_model=ReplanResponse)
def create_replan(payload: ReplanRequest, request: Request) -> ReplanResponse:
    try:
        return replan_day(payload, _provider(request))
    except DomainError:
        raise
    except Exception as exc:
        raise DomainError("PROVIDER_FAILURE", "Travel times could not be calculated.") from exc
