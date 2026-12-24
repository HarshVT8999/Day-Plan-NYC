from urllib.parse import urlencode

from fastapi import APIRouter, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from app.api.deps import db, require_user
from app.auth import SESSION_COOKIE, new_session_token, normalize_email, verify_password
from app.api.calendar import token_expiry
from app.db import (
    consume_magic_link,
    consume_oauth_state,
    create_magic_link,
    create_oauth_state,
    create_session,
    create_user,
    delete_session,
    get_oauth_user,
    get_user_by_email,
    link_oauth_account,
    save_google_tokens,
)
from app.domain.errors import DomainError
from app.mail import magic_link_url, send_magic_link, smtp_configured
from app.oauth import (
    app_base_url,
    github_authorize_url,
    github_configured,
    github_profile,
    google_authorize_url,
    google_configured,
    google_sign_in,
)

router = APIRouter()


class AuthRequest(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=8, max_length=128)


class MagicLinkRequest(BaseModel):
    email: str = Field(min_length=3, max_length=120)


class UserResponse(BaseModel):
    id: str
    email: str


class AuthMethodsResponse(BaseModel):
    password: bool
    google: bool
    github: bool
    magic_link: bool
    magic_link_dev: bool


class MagicLinkResponse(BaseModel):
    status: str
    dev_link: str | None = None


@router.get("/auth/methods", response_model=AuthMethodsResponse)
def auth_methods() -> AuthMethodsResponse:
    return AuthMethodsResponse(
        password=True,
        google=google_configured(),
        github=github_configured(),
        magic_link=True,
        magic_link_dev=not smtp_configured(),
    )


@router.post("/auth/register", response_model=UserResponse)
def register(payload: AuthRequest, request: Request, response: Response) -> UserResponse:
    email = _validated_email(payload.email)
    connection = db(request)
    if get_user_by_email(connection, email) is not None:
        raise DomainError("CONFLICT", "An account with that email already exists.")
    user = create_user(connection, email, payload.password)
    _set_session(connection, response, user["id"])
    return UserResponse(id=user["id"], email=user["email"])


@router.post("/auth/login", response_model=UserResponse)
def login(payload: AuthRequest, request: Request, response: Response) -> UserResponse:
    email = _validated_email(payload.email)
    row = get_user_by_email(db(request), email)
    stored = None if row is None else row["password_hash"]
    stored_hash = stored if isinstance(stored, str) else None
    if row is None or not verify_password(payload.password, stored_hash):
        raise DomainError("UNAUTHENTICATED", "Email or password is incorrect.")
    user = {"id": str(row["id"]), "email": str(row["email"])}
    _set_session(db(request), response, user["id"])
    return UserResponse(id=user["id"], email=user["email"])


@router.post("/auth/logout")
def logout(request: Request, response: Response) -> dict[str, str]:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        delete_session(db(request), token)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "ok"}


@router.get("/auth/me", response_model=UserResponse)
def me(request: Request) -> UserResponse:
    user = require_user(request)
    return UserResponse(id=user["id"], email=user["email"])


@router.post("/auth/magic-link", response_model=MagicLinkResponse)
def request_magic_link(payload: MagicLinkRequest, request: Request) -> MagicLinkResponse:
    email = _validated_email(payload.email)
    token = new_session_token()
    create_magic_link(db(request), email, token)
    send_magic_link(email, token)
    dev_link = None if smtp_configured() else magic_link_url(token)
    return MagicLinkResponse(status="ok", dev_link=dev_link)


@router.get("/auth/magic-link/consume")
def consume_magic_link_route(token: str, request: Request) -> RedirectResponse:
    email = consume_magic_link(db(request), token)
    if email is None:
        return _frontend_redirect(error="That sign-in link is invalid or expired.")
    user = _user_for_email(request, email)
    redirect = _frontend_redirect()
    _set_session(db(request), redirect, user["id"])
    return redirect


@router.get("/auth/google")
def start_google(request: Request) -> RedirectResponse:
    try:
        state = new_session_token()
        create_oauth_state(db(request), state, "google")
        return RedirectResponse(google_authorize_url(state), status_code=302)
    except DomainError as exc:
        return _frontend_redirect(error=exc.message)


@router.get("/auth/google/callback")
def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
) -> RedirectResponse:
    return _finish_oauth(request, "google", code, state)


@router.get("/auth/github")
def start_github(request: Request) -> RedirectResponse:
    state = new_session_token()
    create_oauth_state(db(request), state, "github")
    return RedirectResponse(github_authorize_url(state), status_code=302)


@router.get("/auth/github/callback")
def github_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
) -> RedirectResponse:
    return _finish_oauth(request, "github", code, state)


def _finish_oauth(
    request: Request,
    provider: str,
    code: str | None,
    state: str | None,
) -> RedirectResponse:
    if not code or not state or not consume_oauth_state(db(request), state, provider):
        return _frontend_redirect(error="Sign-in was cancelled or expired.")
    try:
        if provider == "google":
            profile = google_sign_in(code)
        else:
            profile = github_profile(code)
        user = _user_for_oauth(request, provider, profile["subject"], profile["email"])
        if provider == "google":
            save_google_tokens(
                db(request),
                user["id"],
                profile["access_token"],
                profile["refresh_token"],
                token_expiry(profile["expires_in"]),
            )
    except DomainError as exc:
        return _frontend_redirect(error=exc.message)
    redirect = _frontend_redirect()
    _set_session(db(request), redirect, user["id"])
    return redirect


def _user_for_oauth(
    request: Request,
    provider: str,
    subject: str,
    email: str,
) -> dict[str, str]:
    connection = db(request)
    existing_oauth = get_oauth_user(connection, provider, subject)
    if existing_oauth is not None:
        return existing_oauth
    user = _user_for_email(request, normalize_email(email))
    link_oauth_account(connection, provider, subject, user["id"])
    return user


def _user_for_email(request: Request, email: str) -> dict[str, str]:
    connection = db(request)
    row = get_user_by_email(connection, email)
    if row is not None:
        return {"id": str(row["id"]), "email": str(row["email"])}
    return create_user(connection, email, None)


def _validated_email(email: str) -> str:
    normalized = normalize_email(email)
    if "@" not in normalized or "." not in normalized.split("@")[-1]:
        raise DomainError("VALIDATION_ERROR", "Enter a valid email address.")
    return normalized


def _set_session(connection: object, response: Response, user_id: str) -> None:
    import sqlite3

    if not isinstance(connection, sqlite3.Connection):
        raise DomainError("PROVIDER_FAILURE", "Database is not configured.")
    token = new_session_token()
    create_session(connection, user_id, token)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=60 * 60 * 24 * 14,
        path="/",
    )


def _frontend_redirect(error: str | None = None) -> RedirectResponse:
    target = app_base_url()
    if error:
        target = f"{target}/?{urlencode({'auth_error': error})}"
    return RedirectResponse(target, status_code=302)
