import threading

from fastapi.testclient import TestClient

from app.db import DEMO_EMAIL, DEMO_PASSWORD
from app.main import create_app
from tests.factories import day_request, flexible_stop


def _client() -> TestClient:
    return TestClient(create_app())


def test_register_login_and_me() -> None:
    client = _client()
    created = client.post(
        "/api/auth/register",
        json={"email": "Harsh@Example.com", "password": "password1"},
    )
    assert created.status_code == 200
    assert created.json()["email"] == "harsh@example.com"

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "harsh@example.com"

    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401

    logged_in = client.post(
        "/api/auth/login",
        json={"email": "harsh@example.com", "password": "password1"},
    )
    assert logged_in.status_code == 200
    assert client.get("/api/auth/me").json()["email"] == "harsh@example.com"


def test_concurrent_registers_keep_separate_accounts() -> None:
    application = create_app()
    statuses: list[int] = []
    lock = threading.Lock()

    def register(index: int) -> None:
        client = TestClient(application)
        response = client.post(
            "/api/auth/register",
            json={"email": f"user{index}@example.com", "password": "password1"},
        )
        with lock:
            statuses.append(response.status_code)
        me = client.get("/api/auth/me")
        with lock:
            statuses.append(me.status_code)
            assert me.json()["email"] == f"user{index}@example.com"

    threads = [threading.Thread(target=register, args=(index,)) for index in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert statuses == [200] * 16


def test_demo_account_can_sign_in() -> None:
    client = _client()
    response = client.post(
        "/api/auth/login",
        json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
    )
    assert response.status_code == 200
    assert response.json()["email"] == DEMO_EMAIL


def test_duplicate_email_is_rejected() -> None:
    client = _client()
    payload = {"email": "driver@example.com", "password": "password1"}
    assert client.post("/api/auth/register", json=payload).status_code == 200
    again = client.post("/api/auth/register", json=payload)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "CONFLICT"


def test_wrong_password_is_rejected() -> None:
    client = _client()
    response = client.post(
        "/api/auth/login",
        json={"email": DEMO_EMAIL, "password": "wrong-password"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHENTICATED"


def test_plan_works_when_signed_out() -> None:
    client = _client()
    response = client.post("/api/plan", json=day_request().model_dump(mode="json"))
    assert response.status_code == 200
    assert "items" in response.json()


def test_saved_day_round_trip() -> None:
    client = _client()
    client.post(
        "/api/auth/login",
        json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
    )
    day = day_request([flexible_stop("rx", "Pharmacy")]).model_dump(mode="json")
    saved = client.put("/api/day", json={"day": day, "plan": None, "last_replan": None})
    assert saved.status_code == 200
    loaded = client.get("/api/day")
    assert loaded.status_code == 200
    assert loaded.json()["day"]["stops"][0]["id"] == "rx"
