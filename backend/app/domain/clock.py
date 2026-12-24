from datetime import date, datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

from app.domain.errors import DomainError


def ceil_minutes(seconds: int) -> int:
    if seconds <= 0:
        return 0
    return (seconds + 59) // 60


def add_minutes(instant: datetime, minutes: int) -> datetime:
    return instant + timedelta(minutes=minutes)


def minutes_between(later: datetime, earlier: datetime) -> int:
    delta = later - earlier
    return int(delta.total_seconds() // 60)


@lru_cache(maxsize=32)
def _zone(timezone: str) -> ZoneInfo:
    return ZoneInfo(timezone)


@lru_cache(maxsize=64)
def day_bounds(day_date: date, timezone: str) -> tuple[float, float]:
    zone = _zone(timezone)
    start = datetime.combine(day_date, time.min, tzinfo=zone).timestamp()
    end = datetime.combine(day_date + timedelta(days=1), time.min, tzinfo=zone).timestamp()
    return start, end


def reject_if_crosses_midnight(
    instant: datetime,
    day_date: date,
    timezone: str,
    field_name: str,
) -> None:
    start, end = day_bounds(day_date, timezone)
    stamp = instant.timestamp()
    if stamp < start or stamp >= end:
        local_date = instant.astimezone(_zone(timezone)).date()
        raise DomainError(
            "MIDNIGHT_CROSSING",
            "Version 1 rejects a day that crosses midnight.",
            details=[{"field": field_name, "local_date": local_date.isoformat()}],
        )
