import os

from app.domain.errors import DomainError
from app.domain.travel import TravelTimeProvider
from app.providers.fake import FakeProvider
from app.providers.google import GoogleRoutesProvider

DEFAULT_PROVIDER = "fake"


def active_provider_name() -> str:
    raw = os.environ.get("TRAVEL_PROVIDER", DEFAULT_PROVIDER).strip().lower()
    return raw or DEFAULT_PROVIDER


def build_travel_time_provider() -> TravelTimeProvider:
    name = active_provider_name()
    if name == "fake":
        return FakeProvider()
    if name == "google":
        return GoogleRoutesProvider(os.environ.get("GOOGLE_MAPS_SERVER_KEY", "").strip())
    raise DomainError(
        "VALIDATION_ERROR",
        "TRAVEL_PROVIDER must be fake or google.",
        details=[{"TRAVEL_PROVIDER": name}],
    )
