from fastapi import APIRouter, Query

from app.places import PlaceHit, search_places

router = APIRouter()


@router.get("/places/search", response_model=list[PlaceHit])
def places_search(
    q: str = Query(default=""),
    near: str | None = Query(default=None),
    session: str | None = Query(default=None),
) -> list[PlaceHit]:
    return search_places(q, near=near, session=session)
