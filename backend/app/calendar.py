import os
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import httpx

from app.domain.errors import DomainError
from app.oauth import refresh_google_access_token

CALENDAR_EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"


def calendar_connected(tokens: dict[str, str] | None) -> bool:
    return tokens is not None and bool(tokens.get("refresh_token") or tokens.get("access_token"))


def day_events(
    access_token: str,
    date: str,
    timezone: str,
    client: httpx.Client | None = None,
) -> list[dict[str, Any]]:
    zone = _zone(timezone)
    start = datetime.fromisoformat(f"{date}T00:00:00").replace(tzinfo=zone)
    end = start + timedelta(days=1)
    http = client or httpx.Client(timeout=20.0)
    query = urlencode(
        {
            "timeMin": start.isoformat(),
            "timeMax": end.isoformat(),
            "singleEvents": "true",
            "orderBy": "startTime",
        }
    )
    response = http.get(
        f"{CALENDAR_EVENTS_URL}?{query}",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    if response.status_code >= 400:
        raise DomainError("PROVIDER_FAILURE", "Google Calendar could not be read.")
    payload = response.json()
    items = payload.get("items") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        return []
    events: list[dict[str, Any]] = []
    for item in items:
        parsed = _parse_event(item, zone)
        if parsed is not None:
            events.append(parsed)
    return events


def geocode_address(address: str, client: httpx.Client | None = None) -> tuple[float, float] | None:
    key = os.environ.get("GOOGLE_MAPS_SERVER_KEY", "").strip()
    if not key or not address.strip():
        return None
    http = client or httpx.Client(timeout=20.0)
    query = urlencode({"address": address, "key": key})
    response = http.get(f"{GEOCODE_URL}?{query}")
    if response.status_code >= 400:
        return None
    payload = response.json()
    results = payload.get("results") if isinstance(payload, dict) else None
    if not isinstance(results, list) or not results:
        return None
    geometry = results[0].get("geometry") if isinstance(results[0], dict) else None
    location = geometry.get("location") if isinstance(geometry, dict) else None
    if not isinstance(location, dict):
        return None
    lat = location.get("lat")
    lng = location.get("lng")
    if isinstance(lat, int | float) and isinstance(lng, int | float):
        return float(lat), float(lng)
    return None


def valid_access_token(tokens: dict[str, str]) -> tuple[str, dict[str, str] | None]:
    expires_at = datetime.fromisoformat(tokens["expires_at"])
    if expires_at > datetime.now(UTC) + timedelta(minutes=1):
        return tokens["access_token"], None
    refresh_token = tokens.get("refresh_token", "")
    if not refresh_token:
        raise DomainError("UNAUTHENTICATED", "Sign in with Google again to use Calendar.")
    refreshed = refresh_google_access_token(refresh_token)
    expires = datetime.now(UTC) + timedelta(seconds=int(refreshed["expires_in"]))
    updated = {
        "access_token": refreshed["access_token"],
        "refresh_token": refresh_token,
        "expires_at": expires.isoformat(),
    }
    return refreshed["access_token"], updated


def _parse_event(item: object, zone: ZoneInfo) -> dict[str, Any] | None:
    if not isinstance(item, dict):
        return None
    if item.get("status") == "cancelled":
        return None
    start = item.get("start")
    end = item.get("end")
    if not isinstance(start, dict) or not isinstance(end, dict):
        return None
    start_at = start.get("dateTime")
    end_at = end.get("dateTime")
    if not isinstance(start_at, str) or not isinstance(end_at, str):
        return None
    start_dt = datetime.fromisoformat(start_at.replace("Z", "+00:00")).astimezone(zone)
    end_dt = datetime.fromisoformat(end_at.replace("Z", "+00:00")).astimezone(zone)
    duration = max(15, int((end_dt - start_dt).total_seconds() // 60))
    title = item.get("summary")
    location = item.get("location")
    address = location.strip() if isinstance(location, str) else ""
    coords = geocode_address(address) if address else None
    return {
        "id": str(item.get("id") or title or start_at),
        "title": title.strip() if isinstance(title, str) and title.strip() else "Calendar event",
        "start_at": start_dt.isoformat(),
        "end_at": end_dt.isoformat(),
        "duration_min": duration,
        "location": {
            "label": address or (title.strip() if isinstance(title, str) and title.strip() else "Calendar event"),
            "address": address,
            "lat": None if coords is None else coords[0],
            "lng": None if coords is None else coords[1],
        },
    }


def _zone(timezone: str) -> ZoneInfo:
    try:
        return ZoneInfo(timezone)
    except Exception as exc:
        raise DomainError("VALIDATION_ERROR", "Unknown timezone.") from exc
