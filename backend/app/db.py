import json
import os
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

from app.auth import hash_password

DEFAULT_DB_PATH = Path(__file__).resolve().parents[1] / "data" / "day_planner.db"
SESSION_DAYS = 14
MAGIC_LINK_MINUTES = 15
DEMO_EMAIL = "demo@dayplanner.local"
DEMO_PASSWORD = "planner-demo"


def database_path() -> Path:
    configured = os.environ.get("DAY_PLANNER_DB")
    if configured:
        return Path(configured)
    return DEFAULT_DB_PATH


def connect(path: Path | None = None) -> sqlite3.Connection:
    db_path = path or database_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, check_same_thread=False, timeout=5.0)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA busy_timeout = 5000")
    return connection


def init_db(connection: sqlite3.Connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS saved_days (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            payload TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS oauth_accounts (
            provider TEXT NOT NULL,
            subject TEXT NOT NULL,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            PRIMARY KEY (provider, subject)
        );

        CREATE TABLE IF NOT EXISTS oauth_states (
            state TEXT PRIMARY KEY,
            provider TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS magic_links (
            token TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            consumed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS google_tokens (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            access_token TEXT NOT NULL,
            refresh_token TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );
        """
    )
    _migrate_nullable_passwords(connection)
    _seed_demo_user(connection)
    connection.commit()


def create_user(
    connection: sqlite3.Connection,
    email: str,
    password: str | None,
) -> dict[str, str]:
    user_id = str(uuid4())
    created_at = _now()
    password_hash = hash_password(password) if password else None
    connection.execute(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
        (user_id, email, password_hash, created_at),
    )
    connection.commit()
    return {"id": user_id, "email": email}


def get_user_by_email(connection: sqlite3.Connection, email: str) -> sqlite3.Row | None:
    row = connection.execute(
        "SELECT id, email, password_hash FROM users WHERE email = ?",
        (email,),
    ).fetchone()
    return row if isinstance(row, sqlite3.Row) else None


def get_user_by_id(connection: sqlite3.Connection, user_id: str) -> dict[str, str] | None:
    row = connection.execute(
        "SELECT id, email FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if not isinstance(row, sqlite3.Row):
        return None
    return {"id": str(row["id"]), "email": str(row["email"])}


def get_oauth_user(
    connection: sqlite3.Connection,
    provider: str,
    subject: str,
) -> dict[str, str] | None:
    row = connection.execute(
        """
        SELECT users.id, users.email
        FROM oauth_accounts
        JOIN users ON users.id = oauth_accounts.user_id
        WHERE oauth_accounts.provider = ? AND oauth_accounts.subject = ?
        """,
        (provider, subject),
    ).fetchone()
    if not isinstance(row, sqlite3.Row):
        return None
    return {"id": str(row["id"]), "email": str(row["email"])}


def link_oauth_account(
    connection: sqlite3.Connection,
    provider: str,
    subject: str,
    user_id: str,
) -> None:
    connection.execute(
        """
        INSERT OR IGNORE INTO oauth_accounts (provider, subject, user_id)
        VALUES (?, ?, ?)
        """,
        (provider, subject, user_id),
    )
    connection.commit()


def create_oauth_state(connection: sqlite3.Connection, state: str, provider: str) -> None:
    created = datetime.now(UTC)
    expires = created + timedelta(minutes=10)
    connection.execute(
        "INSERT INTO oauth_states (state, provider, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (state, provider, created.isoformat(), expires.isoformat()),
    )
    connection.commit()


def consume_oauth_state(connection: sqlite3.Connection, state: str, provider: str) -> bool:
    row = connection.execute(
        "SELECT provider, expires_at FROM oauth_states WHERE state = ?",
        (state,),
    ).fetchone()
    connection.execute("DELETE FROM oauth_states WHERE state = ?", (state,))
    connection.commit()
    if not isinstance(row, sqlite3.Row):
        return False
    if str(row["provider"]) != provider:
        return False
    return datetime.fromisoformat(str(row["expires_at"])) > datetime.now(UTC)


def create_magic_link(connection: sqlite3.Connection, email: str, token: str) -> None:
    created = datetime.now(UTC)
    expires = created + timedelta(minutes=MAGIC_LINK_MINUTES)
    connection.execute(
        """
        INSERT INTO magic_links (token, email, created_at, expires_at, consumed_at)
        VALUES (?, ?, ?, ?, NULL)
        """,
        (token, email, created.isoformat(), expires.isoformat()),
    )
    connection.commit()


def consume_magic_link(connection: sqlite3.Connection, token: str) -> str | None:
    row = connection.execute(
        "SELECT email, expires_at, consumed_at FROM magic_links WHERE token = ?",
        (token,),
    ).fetchone()
    if not isinstance(row, sqlite3.Row) or row["consumed_at"] is not None:
        return None
    if datetime.fromisoformat(str(row["expires_at"])) <= datetime.now(UTC):
        return None
    connection.execute(
        "UPDATE magic_links SET consumed_at = ? WHERE token = ?",
        (_now(), token),
    )
    connection.commit()
    return str(row["email"])


def create_session(connection: sqlite3.Connection, user_id: str, token: str) -> None:
    created = datetime.now(UTC)
    expires = created + timedelta(days=SESSION_DAYS)
    connection.execute(
        "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (token, user_id, created.isoformat(), expires.isoformat()),
    )
    connection.commit()


def get_session_user(connection: sqlite3.Connection, token: str) -> dict[str, str] | None:
    row = connection.execute(
        """
        SELECT users.id, users.email, sessions.expires_at
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token = ?
        """,
        (token,),
    ).fetchone()
    if not isinstance(row, sqlite3.Row):
        return None
    expires_at = datetime.fromisoformat(str(row["expires_at"]))
    if expires_at <= datetime.now(UTC):
        delete_session(connection, token)
        return None
    return {"id": str(row["id"]), "email": str(row["email"])}


def delete_session(connection: sqlite3.Connection, token: str) -> None:
    connection.execute("DELETE FROM sessions WHERE token = ?", (token,))
    connection.commit()


def save_google_tokens(
    connection: sqlite3.Connection,
    user_id: str,
    access_token: str,
    refresh_token: str,
    expires_at: str,
) -> None:
    existing = load_google_tokens(connection, user_id)
    kept_refresh = refresh_token or (existing["refresh_token"] if existing else "")
    connection.execute(
        """
        INSERT INTO google_tokens (user_id, access_token, refresh_token, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            access_token = excluded.access_token,
            refresh_token = excluded.refresh_token,
            expires_at = excluded.expires_at
        """,
        (user_id, access_token, kept_refresh, expires_at),
    )
    connection.commit()


def load_google_tokens(connection: sqlite3.Connection, user_id: str) -> dict[str, str] | None:
    row = connection.execute(
        """
        SELECT access_token, refresh_token, expires_at
        FROM google_tokens
        WHERE user_id = ?
        """,
        (user_id,),
    ).fetchone()
    if not isinstance(row, sqlite3.Row):
        return None
    return {
        "access_token": str(row["access_token"]),
        "refresh_token": str(row["refresh_token"]),
        "expires_at": str(row["expires_at"]),
    }


def save_day(connection: sqlite3.Connection, user_id: str, payload: dict[str, Any]) -> None:
    connection.execute(
        """
        INSERT INTO saved_days (user_id, payload, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
        """,
        (user_id, json.dumps(payload), _now()),
    )
    connection.commit()


def load_day(connection: sqlite3.Connection, user_id: str) -> dict[str, Any] | None:
    row = connection.execute(
        "SELECT payload FROM saved_days WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    if not isinstance(row, sqlite3.Row):
        return None
    loaded = json.loads(str(row["payload"]))
    if not isinstance(loaded, dict):
        return None
    return loaded


def _migrate_nullable_passwords(connection: sqlite3.Connection) -> None:
    columns = list(connection.execute("PRAGMA table_info(users)"))
    password_column = next((column for column in columns if str(column[1]) == "password_hash"), None)
    if password_column is None or int(password_column[3]) == 0:
        return
    connection.execute("PRAGMA foreign_keys = OFF")
    connection.executescript(
        """
        CREATE TABLE users_new (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT,
            created_at TEXT NOT NULL
        );
        INSERT INTO users_new (id, email, password_hash, created_at)
        SELECT id, email, password_hash, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
        """
    )
    connection.execute("PRAGMA foreign_keys = ON")


def _seed_demo_user(connection: sqlite3.Connection) -> None:
    existing = get_user_by_email(connection, DEMO_EMAIL)
    if existing is None:
        create_user(connection, DEMO_EMAIL, DEMO_PASSWORD)


def _now() -> str:
    return datetime.now(UTC).isoformat()
