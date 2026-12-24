from datetime import date, datetime, timedelta, timezone

from app.domain.models import DayRequest, Location, Stop, StopKind, StopPriority, StopStatus

EASTERN = timezone(timedelta(hours=-5))
DAY = date(2026, 12, 23)


def instant(hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, 23, hour, minute, tzinfo=EASTERN)


def location(
    label: str,
    lat: float | None = 40.7128,
    lng: float | None = -74.0060,
) -> Location:
    return Location(
        label=label,
        address=f"{label} address",
        lat=lat,
        lng=lng,
    )


def flexible_stop(
    stop_id: str,
    title: str,
    *,
    lat: float = 40.7300,
    lng: float = -73.9900,
    duration_min: int = 15,
    priority: StopPriority = StopPriority.MUST,
) -> Stop:
    return Stop(
        id=stop_id,
        title=title,
        location=location(title, lat=lat, lng=lng),
        duration_min=duration_min,
        kind=StopKind.FLEXIBLE,
        priority=priority,
        status=StopStatus.PENDING,
    )


def fixed_stop(
    stop_id: str,
    title: str,
    start_hour: int,
    *,
    lat: float = 40.7500,
    lng: float = -73.9800,
    duration_min: int = 60,
) -> Stop:
    return Stop(
        id=stop_id,
        title=title,
        location=location(title, lat=lat, lng=lng),
        duration_min=duration_min,
        kind=StopKind.FIXED,
        priority=StopPriority.MUST,
        fixed_start=instant(start_hour),
        status=StopStatus.PENDING,
    )


def day_request(stops: list[Stop] | None = None) -> DayRequest:
    return DayRequest(
        date=DAY,
        timezone="America/New_York",
        start_location=location("Home", lat=40.7000, lng=-74.0100),
        start_time=instant(8),
        end_time=instant(18),
        stops=stops if stops is not None else [],
    )
