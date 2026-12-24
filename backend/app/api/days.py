from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.api.deps import db, require_user
from app.db import load_day, save_day
from app.domain.models import DayRequest, Plan, ReplanResponse

router = APIRouter()


class SavedDay(BaseModel):
    day: DayRequest | None = None
    plan: Plan | None = None
    last_replan: ReplanResponse | None = None


@router.get("/day", response_model=SavedDay)
def get_saved_day(request: Request) -> SavedDay:
    user = require_user(request)
    payload = load_day(db(request), user["id"])
    if payload is None:
        return SavedDay()
    return SavedDay.model_validate(payload)


@router.put("/day", response_model=SavedDay)
def put_saved_day(payload: SavedDay, request: Request) -> SavedDay:
    user = require_user(request)
    dumped: dict[str, Any] = payload.model_dump(mode="json")
    save_day(db(request), user["id"], dumped)
    return payload
