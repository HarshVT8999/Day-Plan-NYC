from fastapi.testclient import TestClient
from pytest import MonkeyPatch

from app.main import create_app


def _client() -> TestClient:
    return TestClient(create_app(), follow_redirects=False)


def test_real_gmail_address_can_register() -> None:
    client = _client()
    response = client.post(
        "/api/auth/register",
        json={"email": "Harsh.Driver@gmail.com", "password": "password1"},
    )
    assert response.status_code == 200
    assert response.json()["email"] == "harsh.driver@gmail.com"
    assert client.get("/api/auth/me").json()["email"] == "harsh.driver@gmail.com"


def test_auth_methods_report_password_and_magic_link() -> None:
    response = _client().get("/api/auth/methods")
    assert response.status_code == 200
    body = response.json()
    assert body["password"] is True
    assert body["magic_link"] is True
    assert body["google"] is False
    assert body["github"] is False


def test_magic_link_signs_in_gmail_user() -> None:
    client = _client()
    requested = client.post("/api/auth/magic-link", json={"email": "driver@gmail.com"})
    assert requested.status_code == 200
    dev_link = requested.json()["dev_link"]
    assert isinstance(dev_link, str)
    token = dev_link.split("token=", 1)[1]
    consumed = client.get(f"/api/auth/magic-link/consume?token={token}")
    assert consumed.status_code == 302
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "driver@gmail.com"


def test_google_callback_creates_session(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "google-client")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "google-secret")
    monkeypatch.setattr(
        "app.api.auth.google_sign_in",
        lambda _code: {
            "email": "gmail.user@gmail.com",
            "subject": "google-subject",
            "access_token": "access",
            "refresh_token": "refresh",
            "expires_in": "3600",
        },
    )
    client = _client()
    started = client.get("/api/auth/google")
    assert started.status_code == 302
    location = started.headers["location"]
    assert "accounts.google.com" in location
    assert "calendar.readonly" in location
    state = location.split("state=", 1)[1].split("&", 1)[0]
    finished = client.get(f"/api/auth/google/callback?code=ok&state={state}")
    assert finished.status_code == 302
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "gmail.user@gmail.com"


def test_github_callback_creates_session(monkeypatch: MonkeyPatch) -> None:
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_ID", "github-client")
    monkeypatch.setenv("GITHUB_OAUTH_CLIENT_SECRET", "github-secret")
    monkeypatch.setattr(
        "app.api.auth.github_profile",
        lambda _code: {"email": "octocat@example.com", "subject": "99"},
    )
    client = _client()
    started = client.get("/api/auth/github")
    assert started.status_code == 302
    state = started.headers["location"].split("state=", 1)[1].split("&", 1)[0]
    finished = client.get(f"/api/auth/github/callback?code=ok&state={state}")
    assert finished.status_code == 302
    assert client.get("/api/auth/me").json()["email"] == "octocat@example.com"
