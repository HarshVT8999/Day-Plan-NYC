import os
import smtplib
from email.message import EmailMessage

from app.oauth import app_base_url


def smtp_configured() -> bool:
    return bool(os.environ.get("SMTP_HOST", "").strip())


def magic_link_url(token: str) -> str:
    return f"{app_base_url()}/api/auth/magic-link/consume?token={token}"


def send_magic_link(email: str, token: str) -> None:
    if not smtp_configured():
        return
    message = EmailMessage()
    message["Subject"] = "Your Day planner sign-in link"
    message["From"] = os.environ.get("SMTP_FROM", "noreply@dayplanner.local")
    message["To"] = email
    message.set_content(
        "Use this link to sign in to Day planner. It expires in 15 minutes.\n\n"
        f"{magic_link_url(token)}\n"
    )
    host = os.environ["SMTP_HOST"].strip()
    port = int(os.environ.get("SMTP_PORT", "587"))
    username = os.environ.get("SMTP_USERNAME", "").strip()
    password = os.environ.get("SMTP_PASSWORD", "").strip()
    with smtplib.SMTP(host, port, timeout=20) as smtp:
        smtp.starttls()
        if username:
            smtp.login(username, password)
        smtp.send_message(message)
