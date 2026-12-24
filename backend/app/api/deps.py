import sqlite3

from fastapi import Request

from app.auth import SESSION_COOKIE
from app.db import get_session_user
from app.domain.errors import DomainError


def db(request: Request) -> sqlite3.Connection:
    connection = request.app.state.db
    if not isinstance(connection, sqlite3.Connection):
        raise DomainError("PROVIDER_FAILURE", "Database is not configured.")
    return connection


def require_user(request: Request) -> dict[str, str]:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise DomainError("UNAUTHENTICATED", "Sign in to continue.")
    user = get_session_user(db(request), token)
    if user is None:
        raise DomainError("UNAUTHENTICATED", "Sign in to continue.")
    return user
