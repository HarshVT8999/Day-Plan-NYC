import sqlite3

from fastapi import Request

from app.auth import SESSION_COOKIE
from app.db import connect, get_session_user
from app.domain.errors import DomainError


def db(request: Request) -> sqlite3.Connection:
    existing = getattr(request.state, "db", None)
    if isinstance(existing, sqlite3.Connection):
        return existing
    connection = connect()
    request.state.db = connection
    return connection


def close_request_db(request: Request) -> None:
    connection = getattr(request.state, "db", None)
    if isinstance(connection, sqlite3.Connection):
        connection.close()
        request.state.db = None


def require_user(request: Request) -> dict[str, str]:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise DomainError("UNAUTHENTICATED", "Sign in to continue.")
    user = get_session_user(db(request), token)
    if user is None:
        raise DomainError("UNAUTHENTICATED", "Sign in to continue.")
    return user
