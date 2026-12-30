import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.commerce import Order, Payment, Refund
from app.models.user import User
from app.schemas.commerce import VerifyRazorpayIn
from app.services import razorpay_service
from app.services.order_service import complete_refund, process_refund, record_payment

router = APIRouter(prefix="/payments", tags=["Payments"])
logger = logging.getLogger("luxora.payments")


def _send_owed_refund(db: Session, order: Order) -> None:
    for refund in db.query(Refund).filter(Refund.order_id == order.id, Refund.status == "initiated").all():
        process_refund(db, refund.id)


@router.post("/razorpay/verify")
def verify_razorpay_payment(payload: VerifyRazorpayIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The browser only passes on ids. The signature is recomputed here with our secret, and a forged
    request changes nothing about the order."""
    payment = (
        db.query(Payment)
        .join(Order, Order.id == Payment.order_id)
        .filter(Order.id == payload.order_id, Order.user_id == user.id, Payment.provider_order_id == payload.razorpay_order_id)
        .first()
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found for this order.")
    if not razorpay_service.verify_payment_signature(payload.razorpay_order_id, payload.razorpay_payment_id, payload.razorpay_signature):
        raise HTTPException(status_code=400, detail="We could not verify this payment.")

    order = record_payment(db, payment, payload.razorpay_payment_id, None, "Razorpay checkout")
    db.commit()
    _send_owed_refund(db, order)
    return {"verified": True, "order_id": order.id, "order_number": order.order_number, "status": order.status}


def _handle_event(db: Session, event: dict) -> None:
    kind = event.get("event", "")
    payload = event.get("payload", {})

    if kind == "payment.captured":
        entity = payload.get("payment", {}).get("entity", {})
        payment = db.query(Payment).filter(Payment.provider_order_id == entity.get("order_id")).first() if entity.get("order_id") else None
        if not payment:
            return
        if entity.get("amount") != razorpay_service.to_paise(payment.amount) or entity.get("currency") != payment.currency:
            logger.error("Captured amount does not match order %s; left for manual review", payment.order_id)
            return
        order = record_payment(db, payment, entity["id"], entity.get("method"), "Razorpay webhook")
        db.commit()
        _send_owed_refund(db, order)

    elif kind == "payment.failed":
        # The customer can retry on the same Razorpay order, so the order stays open until it expires.
        entity = payload.get("payment", {}).get("entity", {})
        payment = db.query(Payment).filter(Payment.provider_order_id == entity.get("order_id")).first() if entity.get("order_id") else None
        if payment and payment.status == "created":
            db.query(Order).filter(Order.id == payment.order_id, Order.status == "pending_payment").update({"payment_status": "failed"})
            db.commit()

    elif kind in ("refund.processed", "refund.failed"):
        entity = payload.get("refund", {}).get("entity", {})
        refund = db.query(Refund).filter(Refund.provider_refund_id == entity.get("id")).first() if entity.get("id") else None
        if not refund:
            return
        if kind == "refund.processed":
            complete_refund(db, refund, "Refund processed by Razorpay")
        elif refund.status != "processed":
            refund.status = "failed"
        db.commit()


@router.post("/razorpay/webhook")
async def razorpay_webhook(request: Request, x_razorpay_signature: str = Header(default=""), db: Session = Depends(get_db)):
    raw_body = await request.body()
    if not razorpay_service.verify_webhook_signature(raw_body, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature.")
    try:
        event = json.loads(raw_body)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid webhook body.")
    await run_in_threadpool(_handle_event, db, event)
    return {"status": "ok"}
