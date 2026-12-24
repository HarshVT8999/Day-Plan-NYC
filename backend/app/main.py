from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.calendar import router as calendar_router
from app.api.days import router as days_router
from app.api.errors import register_error_handlers
from app.api.health import router as health_router
from app.api.plan import router as plan_router
from app.db import connect, init_db
from app.envload import load_env_file
from app.providers.factory import build_travel_time_provider


def create_app() -> FastAPI:
    load_env_file()
    application = FastAPI(title="Day planner", version="0.1.0")
    application.state.travel_time_provider = build_travel_time_provider()
    connection = connect()
    init_db(connection)
    application.state.db = connection
    application.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_error_handlers(application)
    application.include_router(health_router, prefix="/api")
    application.include_router(auth_router, prefix="/api")
    application.include_router(days_router, prefix="/api")
    application.include_router(calendar_router, prefix="/api")
    application.include_router(plan_router, prefix="/api")
    return application


app = create_app()
