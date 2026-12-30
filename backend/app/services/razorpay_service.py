import hashlib
import hmac
from decimal import Decimal
from typing import Any, Optional

from app.core.config import settings


def _get_client():
    if not settings.razorpay_configured:
        raise RuntimeError("Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.")
    import razorpay

    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))


def to_paise(amount: Decimal) -> int:
    return int((Decimal(str(amount)) * 100).to_integral_value())


def create_razorpay_order(amount: Decimal, receipt: str, notes: Optional[dict[str, str]] = None) -> dict[str, Any]:
    return _get_client().order.create({
        "amount": to_paise(amount),
        "currency": settings.CURRENCY,
        "receipt": receipt[:40],
        "notes": notes or {},
        "payment_capture": 1,
    })


def fetch_payment(payment_id: str) -> dict[str, Any]:
    return _get_client().payment.fetch(payment_id)


def find_captured_payment(provider_order_id: str, amount: Decimal) -> Optional[dict[str, Any]]:
    payments = _get_client().order.payments(provider_order_id)
    return next(
        (p for p in payments.get("items", []) if p.get("status") == "captured" and p.get("amount") == to_paise(amount)),
        None,
    )


def create_refund(payment_id: str, amount: Decimal, receipt: str) -> dict[str, Any]:
    # We only ever refund the full amount, and Razorpay refuses refunds beyond what was captured,
    # so retrying after a timeout cannot pay a customer twice.
    return _get_client().payment.refund(payment_id, {"amount": to_paise(amount), "receipt": receipt[:40]})


def _matches(secret: str, message: bytes, signature: str) -> bool:
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), signature.encode())


def verify_payment_signature(order_id: str, payment_id: str, signature: str) -> bool:
    return _matches(settings.RAZORPAY_KEY_SECRET, f"{order_id}|{payment_id}".encode(), signature)


def verify_webhook_signature(raw_body: bytes, signature: str) -> bool:
    return _matches(settings.RAZORPAY_WEBHOOK_SECRET, raw_body, signature)
