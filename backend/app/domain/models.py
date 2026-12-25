from datetime import date, datetime
from enum import StrEnum
from typing import Self
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator


class StopKind(StrEnum):
    FIXED = "fixed"
    FLEXIBLE = "flexible"


class StopPriority(StrEnum):
    MUST = "must"
    OPTIONAL = "optional"


class StopStatus(StrEnum):
    PENDING = "pending"
    DONE = "done"


class TravelMode(StrEnum):
    DRIVE = "drive"
    WALK = "walk"
    BIKE = "bike"


class UnscheduledReason(StrEnum):
    WINDOW_SHORTER_THAN_DURATION = "WINDOW_SHORTER_THAN_DURATION"
    DOES_NOT_FIT = "DOES_NOT_FIT"
    CONFLICTS_WITH_FIXED = "CONFLICTS_WITH_FIXED"
    UNREACHABLE = "UNREACHABLE"
    DROPPED_ON_REPLAN = "DROPPED_ON_REPLAN"


class WarningCode(StrEnum):
    FIXED_OVERLAP = "FIXED_OVERLAP"
    FIXED_UNREACHABLE = "FIXED_UNREACHABLE"
    FIXED_LATE = "FIXED_LATE"
    WAIT_BEFORE_FIXED = "WAIT_BEFORE_FIXED"
    RETURN_TIGHT = "RETURN_TIGHT"


def _require_aware(value: datetime) -> datetime:
    if value.tzinfo is None or value.tzinfo.utcoffset(value) is None:
        raise ValueError("Times must be ISO 8601 with a UTC offset")
    return value


class Location(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    address: str = Field(min_length=1, max_length=200)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    def has_coordinates(self) -> bool:
        return self.lat is not None and self.lng is not None

    def rounded_coordinates(self) -> tuple[float, float]:
        if self.lat is None or self.lng is None:
            raise ValueError("Location is missing coordinates")
        return (round(self.lat, 6), round(self.lng, 6))


class Stop(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=80)
    location: Location
    duration_min: int = Field(ge=1)
    kind: StopKind
    priority: StopPriority
    fixed_start: datetime | None = None
    window_start: datetime | None = None
    window_end: datetime | None = None
    status: StopStatus = StopStatus.PENDING

    @field_validator("fixed_start", "window_start", "window_end")
    @classmethod
    def aware_optional_instant(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return _require_aware(value)

    @model_validator(mode="after")
    def check_kind_invariants(self) -> Self:
        if self.kind is StopKind.FIXED:
            if self.fixed_start is None:
                raise ValueError("fixed_start is required for fixed stops")
            if self.window_start is not None or self.window_end is not None:
                raise ValueError("fixed stops cannot have a time window")
        else:
            if self.fixed_start is not None:
                raise ValueError("flexible stops cannot have fixed_start")
            if (
                self.window_start is not None
                and self.window_end is not None
                and self.window_start >= self.window_end
            ):
                raise ValueError("window_start must be before window_end")
        return self


class DayRequest(BaseModel):
    date: date
    timezone: str = Field(min_length=1)
    start_location: Location
    start_time: datetime
    end_time: datetime
    return_to_start: bool = False
    return_deadline: bool = True
    buffer_min: int = Field(default=5, ge=0)
    travel_mode: TravelMode = TravelMode.DRIVE
    stops: list[Stop]

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("timezone must be a valid IANA name") from exc
        return value

    @field_validator("start_time", "end_time")
    @classmethod
    def aware_instant(cls, value: datetime) -> datetime:
        return _require_aware(value)


class PlanItem(BaseModel):
    stop_id: str
    leave_by: datetime
    arrive_at: datetime
    start_at: datetime
    end_at: datetime
    drive_min: int = Field(ge=0)
    late_min: int = Field(default=0, ge=0)

    @field_validator("leave_by", "arrive_at", "start_at", "end_at")
    @classmethod
    def aware_instant(cls, value: datetime) -> datetime:
        return _require_aware(value)


class ReturnLeg(BaseModel):
    leave_by: datetime
    arrive_at: datetime
    drive_min: int = Field(ge=0)

    @field_validator("leave_by", "arrive_at")
    @classmethod
    def aware_instant(cls, value: datetime) -> datetime:
        return _require_aware(value)


class UnscheduledStop(BaseModel):
    stop_id: str
    reason: UnscheduledReason
    message: str = Field(min_length=1)


class Warning(BaseModel):
    code: WarningCode
    message: str = Field(min_length=1)
    stop_ids: list[str]


class Plan(BaseModel):
    items: list[PlanItem]
    return_leg: ReturnLeg | None = None
    unscheduled: list[UnscheduledStop]
    warnings: list[Warning]
    total_drive_min: int = Field(ge=0)
    finish_at: datetime

    @field_validator("finish_at")
    @classmethod
    def aware_instant(cls, value: datetime) -> datetime:
        return _require_aware(value)


class MovedChange(BaseModel):
    stop_id: str
    previous_leave_by: datetime
    new_leave_by: datetime
    previous_start_at: datetime
    new_start_at: datetime


class DroppedChange(BaseModel):
    stop_id: str
    reason: UnscheduledReason
    message: str = Field(min_length=1)


class LateChange(BaseModel):
    stop_id: str
    late_min: int = Field(ge=1)
    fixed_start: datetime
    start_at: datetime


class ChangeSet(BaseModel):
    moved: list[MovedChange]
    dropped: list[DroppedChange]
    late: list[LateChange]


class ReplanRequest(BaseModel):
    day: DayRequest
    current_location: Location
    now: datetime
    previous_plan: Plan

    @field_validator("now")
    @classmethod
    def aware_instant(cls, value: datetime) -> datetime:
        return _require_aware(value)


class ReplanResponse(BaseModel):
    plan: Plan
    changes: ChangeSet
