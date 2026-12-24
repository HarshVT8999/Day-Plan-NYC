from fastapi import APIRouter
from pydantic import BaseModel

from app.providers.factory import active_provider_name

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    provider: str


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", provider=active_provider_name())
