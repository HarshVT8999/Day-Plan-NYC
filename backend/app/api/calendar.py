from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.api.deps import db, require_user
from app.calendar import calendar_connected, day_events, valid_access_token
from app.db import load_google_tokens, save_google_tokens
from app.domain.errors import DomainError

router = APIRouter()


class CalendarLocation(BaseModel):
    label: str
    address: str
    lat: float | None
    lng: float | None


class CalendarEvent(BaseModel):
    id: str
    title: str
    start_at: str
    end_at: str
    duration_min: int
    location: CalendarLocation


class CalendarDayResponse(BaseModel):
    connected: bool
    events: list[CalendarEvent]


class CalendarQuery(BaseModel):
    date: str = Field(min_length=10, max_length=10)
    timezone: str = Field(min_length=1, max_length=64)


@router.get("/calendar/status")
def calendar_status(request: Request) -> dict[str, bool]:
    user = require_user(request)
    tokens = load_google_tokens(db(request), user["id"])
    return {"connected": calendar_connected(tokens)}


@router.get("/calendar/events", response_model=CalendarDayResponse)
def calendar_events(request: Request, date: str, timezone: str) -> CalendarDayResponse:
    user = require_user(request)
    query = CalendarQuery(date=date, timezone=timezone)
    tokens = load_google_tokens(db(request), user["id"])
    if not calendar_connected(tokens) or tokens is None:
        raise DomainError("UNAUTHENTICATED", "Sign in with Google to use your calendar.")
    access_token, updated = valid_access_token(tokens)
    if updated is not None:
        save_google_tokens(
            db(request),
            user["id"],
            updated["access_token"],
            updated["refresh_token"],
            updated["expires_at"],
        )
    events = day_events(access_token, query.date, query.timezone)
    return CalendarDayResponse(
        connected=True,
        events=[CalendarEvent.model_validate(event) for event in events],
    )


def token_expiry(expires_in: str) -> str:
    return (datetime.now(UTC) + timedelta(seconds=int(expires_in))).isoformat()
