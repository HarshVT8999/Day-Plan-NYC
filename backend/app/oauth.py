import os
from typing import Any, Protocol
from urllib.parse import urlencode

import httpx

from app.domain.errors import DomainError

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
GOOGLE_SCOPES = "openid email profile https://www.googleapis.com/auth/calendar.readonly"
GITHUB_AUTH_URL = "https://github.com/login/oauth/authorize"
GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"
GITHUB_USER_URL = "https://api.github.com/user"
GITHUB_EMAILS_URL = "https://api.github.com/user/emails"


class HttpClient(Protocol):
    def post(
        self,
        url: str,
        data: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response: ...

    def get(self, url: str, headers: dict[str, str] | None = None) -> httpx.Response: ...


def app_base_url() -> str:
    return os.environ.get("APP_BASE_URL", "http://127.0.0.1:5173").rstrip("/")


def google_configured() -> bool:
    return bool(_google_client_id() and _google_client_secret())


def github_configured() -> bool:
    return bool(_github_client_id() and _github_client_secret())


def google_authorize_url(state: str) -> str:
    _require_google()
    query = urlencode(
        {
            "client_id": _google_client_id(),
            "redirect_uri": f"{app_base_url()}/api/auth/google/callback",
            "response_type": "code",
            "scope": GOOGLE_SCOPES,
            "state": state,
            "access_type": "offline",
            "include_granted_scopes": "true",
            "prompt": "consent",
        }
    )
    return f"{GOOGLE_AUTH_URL}?{query}"


def github_authorize_url(state: str) -> str:
    _require_github()
    query = urlencode(
        {
            "client_id": _github_client_id(),
            "redirect_uri": f"{app_base_url()}/api/auth/github/callback",
            "scope": "read:user user:email",
            "state": state,
        }
    )
    return f"{GITHUB_AUTH_URL}?{query}"


def google_profile(code: str, client: HttpClient | None = None) -> dict[str, str]:
    signed_in = google_sign_in(code, client)
    return {"email": signed_in["email"], "subject": signed_in["subject"]}


def google_sign_in(code: str, client: HttpClient | None = None) -> dict[str, str]:
    _require_google()
    http = client or httpx.Client(timeout=20.0)
    token_response = http.post(
        GOOGLE_TOKEN_URL,
        data={
            "code": code,
            "client_id": _google_client_id(),
            "client_secret": _google_client_secret(),
            "redirect_uri": f"{app_base_url()}/api/auth/google/callback",
            "grant_type": "authorization_code",
        },
    )
    token_payload = _json_object(token_response, "Google token exchange failed.")
    access_token = token_payload.get("access_token")
    if not isinstance(access_token, str) or not access_token:
        raise DomainError("UNAUTHENTICATED", "Google did not return an access token.")
    profile_response = http.get(
        GOOGLE_USERINFO_URL,
        headers={"Authorization": f"Bearer {access_token}"},
    )
    profile = _json_object(profile_response, "Google profile lookup failed.")
    email = profile.get("email")
    subject = profile.get("sub")
    verified = profile.get("email_verified")
    if not isinstance(email, str) or not isinstance(subject, str):
        raise DomainError("UNAUTHENTICATED", "Google did not return a verified email.")
    if verified not in (True, "true"):
        raise DomainError("UNAUTHENTICATED", "Google email is not verified.")
    refresh_token = token_payload.get("refresh_token")
    expires_in = token_payload.get("expires_in")
    return {
        "email": email,
        "subject": subject,
        "access_token": access_token,
        "refresh_token": refresh_token if isinstance(refresh_token, str) else "",
        "expires_in": str(expires_in) if isinstance(expires_in, int) else "3600",
    }


def refresh_google_access_token(refresh_token: str, client: HttpClient | None = None) -> dict[str, str]:
    _require_google()
    http = client or httpx.Client(timeout=20.0)
    token_response = http.post(
        GOOGLE_TOKEN_URL,
        data={
            "client_id": _google_client_id(),
            "client_secret": _google_client_secret(),
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
    )
    token_payload = _json_object(token_response, "Google token refresh failed.")
    access_token = token_payload.get("access_token")
    if not isinstance(access_token, str) or not access_token:
        raise DomainError("UNAUTHENTICATED", "Google did not return an access token.")
    expires_in = token_payload.get("expires_in")
    return {
        "access_token": access_token,
        "expires_in": str(expires_in) if isinstance(expires_in, int) else "3600",
    }


def github_profile(code: str, client: HttpClient | None = None) -> dict[str, str]:
    _require_github()
    http = client or httpx.Client(timeout=20.0)
    token_response = http.post(
        GITHUB_TOKEN_URL,
        data={
            "code": code,
            "client_id": _github_client_id(),
            "client_secret": _github_client_secret(),
            "redirect_uri": f"{app_base_url()}/api/auth/github/callback",
        },
        headers={"Accept": "application/json"},
    )
    token_payload = _json_object(token_response, "GitHub token exchange failed.")
    access_token = token_payload.get("access_token")
    if not isinstance(access_token, str) or not access_token:
        raise DomainError("UNAUTHENTICATED", "GitHub did not return an access token.")
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
    }
    user_response = http.get(GITHUB_USER_URL, headers=headers)
    user_payload = _json_object(user_response, "GitHub profile lookup failed.")
    subject = user_payload.get("id")
    email = user_payload.get("email")
    if not isinstance(email, str) or not email:
        emails_response = http.get(GITHUB_EMAILS_URL, headers=headers)
        email = _primary_github_email(emails_response)
    if subject is None or not isinstance(email, str):
        raise DomainError("UNAUTHENTICATED", "GitHub did not return a verified email.")
    return {"email": email, "subject": str(subject)}


def _primary_github_email(response: httpx.Response) -> str:
    if response.status_code >= 400:
        raise DomainError("UNAUTHENTICATED", "GitHub email lookup failed.")
    payload = response.json()
    if not isinstance(payload, list):
        raise DomainError("UNAUTHENTICATED", "GitHub email lookup failed.")
    for item in payload:
        if (
            isinstance(item, dict)
            and item.get("primary") is True
            and item.get("verified") is True
            and isinstance(item.get("email"), str)
        ):
            return str(item["email"])
    raise DomainError("UNAUTHENTICATED", "GitHub did not return a verified email.")


def _json_object(response: httpx.Response, message: str) -> dict[str, Any]:
    if response.status_code >= 400:
        raise DomainError("UNAUTHENTICATED", message)
    payload = response.json()
    if not isinstance(payload, dict):
        raise DomainError("UNAUTHENTICATED", message)
    return payload


def _google_client_id() -> str:
    return os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip()


def _google_client_secret() -> str:
    return os.environ.get("GOOGLE_OAUTH_CLIENT_SECRET", "").strip()


def _github_client_id() -> str:
    return os.environ.get("GITHUB_OAUTH_CLIENT_ID", "").strip()


def _github_client_secret() -> str:
    return os.environ.get("GITHUB_OAUTH_CLIENT_SECRET", "").strip()


def _require_google() -> None:
    if not google_configured():
        raise DomainError(
            "VALIDATION_ERROR",
            "Google sign-in needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET.",
        )


def _require_github() -> None:
    if not github_configured():
        raise DomainError(
            "VALIDATION_ERROR",
            "GitHub sign-in needs GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET.",
        )
