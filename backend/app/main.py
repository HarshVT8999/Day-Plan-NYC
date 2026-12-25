from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.calendar import router as calendar_router
from app.api.days import router as days_router
from app.api.deps import close_request_db
from app.api.errors import register_error_handlers
from app.api.health import router as health_router
from app.api.places import router as places_router
from app.api.plan import router as plan_router
from app.db import connect, init_db
from app.envload import load_env_file
from app.providers.factory import build_travel_time_provider


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    connection = connect()
    try:
        init_db(connection)
    finally:
        connection.close()
    yield


def create_app() -> FastAPI:
    load_env_file()
    connection = connect()
    try:
        init_db(connection)
    finally:
        connection.close()
    application = FastAPI(title="NYC Day", version="0.1.0", lifespan=lifespan)
    application.state.travel_time_provider = build_travel_time_provider()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def close_db_after_request(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        try:
            return await call_next(request)
        finally:
            close_request_db(request)

    register_error_handlers(application)
    application.include_router(health_router, prefix="/api")
    application.include_router(auth_router, prefix="/api")
    application.include_router(days_router, prefix="/api")
    application.include_router(calendar_router, prefix="/api")
    application.include_router(plan_router, prefix="/api")
    application.include_router(places_router, prefix="/api")
    return application


app = create_app()
