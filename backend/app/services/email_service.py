import html
import logging
import smtplib
from concurrent.futures import ThreadPoolExecutor
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import List

from app.core.config import settings

logger = logging.getLogger("luxora.email")

# In-memory recent outbox ring buffer for dev/testing inspection (never logs secrets)
RECENT_EMAILS: List[dict] = []
_mailer = ThreadPoolExecutor(max_workers=2, thread_name_prefix="mailer")


def _render_luxury_email(subject: str, body_html: str) -> str:
    return f"""
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:0;background:#F7F3EC;font-family:Georgia,serif;color:#111111;">
      <div style="max-width:600px;margin:24px auto;background:#FFFFFF;border:1px solid #E6DCCB;">
        <div style="background:#0E0E0E;color:#F7F3EC;padding:24px;text-align:center;letter-spacing:0.28em;font-size:20px;">
          LUXORA
        </div>
        <div style="padding:32px;line-height:1.65;font-size:15px;">
          <h2 style="margin-top:0;font-weight:400;color:#111111;">{html.escape(subject)}</h2>
          {body_html}
        </div>
        <div style="padding:20px;background:#F7F3EC;border-top:1px solid #E6DCCB;text-align:center;font-size:12px;color:#6E6256;">
          LUXORA Atelier &bull; Luxury Fashion &amp; AI Styling<br/>
          <a href="{settings.FRONTEND_URL}" style="color:#9A7B3E;text-decoration:none;">Visit LUXORA</a>
        </div>
      </div>
    </body>
    </html>
    """


def send_email(to_email: str, subject: str, body_html: str) -> bool:
    html_content = _render_luxury_email(subject, body_html)
    RECENT_EMAILS.append({"to": to_email, "subject": subject, "sent_via": "smtp" if settings.email_configured else "console_outbox"})
    if len(RECENT_EMAILS) > 100:
        RECENT_EMAILS.pop(0)

    if not settings.email_configured:
        logger.info("Email not sent, SMTP is not configured: %s", subject)
        return False
    _mailer.submit(_deliver, to_email, subject, html_content)
    return True


def _deliver(to_email: str, subject: str, html_content: str) -> bool:
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
        msg["To"] = to_email
        msg.attach(MIMEText(html_content, "html", "utf-8"))

        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception as exc:
        logger.error("Failed sending email %r: %s", subject, type(exc).__name__)
        return False


def send_verification_email(to_email: str, full_name: str, token: str) -> bool:
    link = f"{settings.FRONTEND_URL}/verify-email?token={token}"
    return send_email(
        to_email,
        "Verify your LUXORA account",
        f"<p>Dear {html.escape(full_name)},</p><p>Welcome to LUXORA. Please confirm your email address to activate full atelier benefits and rewards.</p>"
        f'<p style="margin:24px 0;"><a href="{link}" style="background:#0E0E0E;color:#F7F3EC;padding:12px 24px;text-decoration:none;letter-spacing:0.12em;">VERIFY EMAIL</a></p>',
    )


def send_password_reset_email(to_email: str, full_name: str, token: str) -> bool:
    link = f"{settings.FRONTEND_URL}/reset-password?token={token}"
    return send_email(
        to_email,
        "Reset your LUXORA password",
        f"<p>Dear {html.escape(full_name)},</p><p>A password reset was requested for your account. This link expires in 30 minutes.</p>"
        f'<p style="margin:24px 0;"><a href="{link}" style="background:#0E0E0E;color:#F7F3EC;padding:12px 24px;text-decoration:none;letter-spacing:0.12em;">RESET PASSWORD</a></p>'
        "<p>If you did not request this, you can safely ignore this message.</p>",
    )

