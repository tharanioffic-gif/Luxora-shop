"""Order lifecycle: every status change, stock movement, refund and points award goes through here."""
import logging
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import as_utc, utcnow
from app.models.catalog import Inventory, Product, ProductVariant
from app.models.commerce import Cart, CartItem, Coupon, CouponUsage, Order, OrderItem, Payment, Refund, ReturnRequest
from app.models.user import User
from app.services import razorpay_service
from app.services.loyalty_service import apply_reward_transaction, get_or_create_reward_account, has_transaction
from app.services.notification_service import create_notification, notify_restock

logger = logging.getLogger("luxora.orders")

# Statuses an administrator may move an order to by hand. Cancelling, returns and refunds have side
# effects on stock, points and money, so they use the dedicated functions below.
TRANSITIONS = {
    "confirmed": {"processing", "packed", "shipped"},
    "processing": {"packed", "shipped"},
    "packed": {"shipped"},
    "shipped": {"out_for_delivery", "delivered"},
    "out_for_delivery": {"delivered"},
}
CANCELLABLE = {"pending_payment", "confirmed", "processing"}
ADMIN_CANCELLABLE = CANCELLABLE | {"packed"}
# Orders that count as real sales in reports.
SOLD_STATUSES = ("confirmed", "processing", "packed", "shipped", "out_for_delivery", "delivered", "return_requested")

STATUS_COPY = {
    "processing": "Your order is being prepared.",
    "packed": "Your order is packed and ready to leave us.",
    "shipped": "Your order is on its way.",
    "out_for_delivery": "Your order is out for delivery today.",
    "delivered": "Your order has been delivered. We hope you love it.",
}


def lock_order(db: Session, order_id: str, user_id: str | None = None) -> Order:
    db.flush()
    query = db.query(Order).filter(Order.id == order_id)
    if user_id:
        query = query.filter(Order.user_id == user_id)
    order = query.with_for_update().populate_existing().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return order


def add_history(order: Order, status: str, note: str) -> None:
    order.status_history = [*(order.status_history or []), {"status": status, "at": utcnow().isoformat(), "note": note}]


def lock_inventory(db: Session, variant_ids: list[str]) -> dict[str, Inventory]:
    """Lock rows in a stable order so two overlapping checkouts cannot deadlock."""
    db.flush()
    rows = (
        db.query(Inventory)
        .filter(Inventory.variant_id.in_(variant_ids))
        .order_by(Inventory.variant_id)
        .with_for_update()
        .populate_existing()
        .all()
    )
    return {row.variant_id: row for row in rows}


def set_stock(db: Session, inventory: Inventory, quantity: int) -> None:
    was_empty = inventory.available <= 0
    inventory.quantity = quantity
    if was_empty and inventory.available > 0:
        notify_restock(db, db.get(ProductVariant, inventory.variant_id))


def _restock_items(db: Session, order: Order) -> None:
    stock = lock_inventory(db, [i.variant_id for i in order.items if i.variant_id])
    for item in order.items:
        if item.variant_id in stock:
            set_stock(db, stock[item.variant_id], stock[item.variant_id].quantity + item.quantity)


def _adjust_sold_counts(db: Session, order: Order, sign: int) -> None:
    for item in order.items:
        if item.product_id:
            db.query(Product).filter(Product.id == item.product_id).update(
                {Product.sold_count: Product.sold_count + sign * item.quantity}, synchronize_session=False
            )


def confirm_order(db: Session, order: Order, note: str) -> None:
    """A placed order becomes a sale: COD on checkout, online orders once payment is verified."""
    order.status = "confirmed"
    add_history(order, "confirmed", note)
    _adjust_sold_counts(db, order, 1)
    # Remove only what was bought; the customer may have added more while paying.
    cart = db.query(Cart).filter(Cart.user_id == order.user_id).first()
    if cart:
        for item in order.items:
            db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.variant_id == item.variant_id).delete()
        cart.coupon_code = None
    create_notification(
        db, order.user_id, "order", f"Order confirmed: {order.order_number}",
        f"Thank you. Order {order.order_number} for ₹{order.total_amount:,.2f} is confirmed.", f"/orders?order={order.id}",
    )


def record_payment(db: Session, payment: Payment, provider_payment_id: str, method: str | None, source: str) -> Order:
    """Idempotent: the browser callback and the webhook both land here, in either order."""
    order = lock_order(db, payment.order_id)
    db.refresh(payment)
    if payment.status in ("paid", "refunded"):
        return order
    payment.status = "paid"
    payment.provider_payment_id = provider_payment_id
    payment.method = method or payment.method
    order.payment_status = "paid"
    if order.status == "pending_payment":
        confirm_order(db, order, f"Payment verified ({source})")
    else:
        # Money arrived after the order expired or was cancelled: send it straight back.
        add_history(order, order.status, "Late payment received; refund started")
        start_refund(db, order, "Payment received after the order was cancelled")
    return order


def start_refund(db: Session, order: Order, reason: str) -> Refund | None:
    """Record that money is owed. The provider is called after commit by process_refund."""
    payment = next((p for p in order.payments if p.status == "paid"), None)
    if not payment:
        return None
    open_refund = db.query(Refund).filter(Refund.payment_id == payment.id, Refund.status != "failed").first()
    if open_refund:
        return open_refund
    refund = Refund(
        payment_id=payment.id,
        order_id=order.id,
        amount=payment.amount,
        reason=reason[:255],
        # Cash cannot be returned through the gateway; the team pays it out and marks it done.
        status="initiated" if payment.provider == "razorpay" else "manual",
    )
    db.add(refund)
    order.payment_status = "refund_pending"
    db.flush()
    return refund


def complete_refund(db: Session, refund: Refund, note: str) -> None:
    if refund.status == "processed":
        return
    refund.status = "processed"
    order = lock_order(db, refund.order_id)
    order.payment_status = "refunded"
    payment = db.get(Payment, refund.payment_id)
    payment.status = "refunded"
    add_history(order, "refunded", note)
    create_notification(
        db, order.user_id, "order", f"Refund complete: {order.order_number}",
        f"₹{refund.amount:,.2f} for order {order.order_number} has been refunded.", f"/orders?order={order.id}",
    )


def process_refund(db: Session, refund_id: str) -> str:
    """Send an initiated refund to Razorpay. Safe to retry: a row is claimed before the network call."""
    claimed = (
        db.query(Refund)
        .filter(Refund.id == refund_id, Refund.status == "initiated")
        .update({"status": "sending"}, synchronize_session=False)
    )
    db.commit()
    refund = db.get(Refund, refund_id)
    db.refresh(refund)
    if not claimed:
        return refund.status
    payment = db.get(Payment, refund.payment_id)
    try:
        result = razorpay_service.create_refund(payment.provider_payment_id, refund.amount, refund.id)
    except Exception as exc:
        logger.error("Refund %s was not accepted by Razorpay: %s", refund.id, type(exc).__name__)
        refund.status = "failed"
        db.commit()
        return refund.status
    refund.provider_refund_id = result.get("id")
    if result.get("status") == "processed":
        complete_refund(db, refund, "Refund processed by Razorpay")
    else:
        refund.status = "pending"  # the refund.processed webhook finishes it
    db.commit()
    return refund.status


def _undo_points(db: Session, order: Order) -> None:
    if order.loyalty_points_used and not has_transaction(db, order.user_id, "refund_reversal", order.id):
        apply_reward_transaction(
            db, order.user_id, order.loyalty_points_used, "refund_reversal",
            f"Points returned from order {order.order_number}", order.id,
        )
    if has_transaction(db, order.user_id, "earn_purchase", order.id) and not has_transaction(db, order.user_id, "earn_reversal", order.id):
        balance = get_or_create_reward_account(db, order.user_id).points_balance
        take_back = min(order.loyalty_points_earned, balance)
        if take_back:
            apply_reward_transaction(
                db, order.user_id, -take_back, "earn_reversal", f"Points reversed for returned order {order.order_number}", order.id
            )


def cancel_order(db: Session, order: Order, reason: str, allowed: set[str] = CANCELLABLE) -> Refund | None:
    if order.status not in allowed:
        raise HTTPException(status_code=409, detail="This order can no longer be cancelled.")
    was_sold = order.status != "pending_payment"
    order.status = "cancelled"
    order.cancelled_reason = reason
    add_history(order, "cancelled", reason)
    _restock_items(db, order)
    if was_sold:
        _adjust_sold_counts(db, order, -1)
    for usage in db.query(CouponUsage).filter(CouponUsage.order_id == order.id).all():
        db.query(Coupon).filter(Coupon.id == usage.coupon_id, Coupon.used_count > 0).update(
            {Coupon.used_count: Coupon.used_count - 1}, synchronize_session=False
        )
        db.delete(usage)
    _undo_points(db, order)
    refund = start_refund(db, order, reason)
    create_notification(
        db, order.user_id, "order", f"Order cancelled: {order.order_number}",
        f"Order {order.order_number} was cancelled." + (" Your refund has been started." if refund else ""),
        f"/orders?order={order.id}",
    )
    return refund


def advance_order(db: Session, order: Order, status: str, note: str = "", tracking_number: str | None = None) -> None:
    if status not in TRANSITIONS.get(order.status, set()):
        raise HTTPException(status_code=409, detail=f"An order that is {order.status.replace('_', ' ')} cannot move to {status.replace('_', ' ')}.")
    order.status = status
    if tracking_number:
        order.tracking_number = tracking_number
    add_history(order, status, note or STATUS_COPY[status])
    if status == "delivered":
        if order.payment_method == "cod":
            order.payment_status = "paid"
            for payment in order.payments:
                payment.status = "paid"
        _award_points(db, order)
    message = STATUS_COPY[status]
    if status == "shipped" and order.tracking_number:
        message += f" Tracking number: {order.tracking_number}."
    category = "order" if status in ("processing", "packed") else "shipping"
    create_notification(db, order.user_id, category, f"{status.replace('_', ' ').capitalize()}: {order.order_number}", message, f"/orders?order={order.id}")


def _award_points(db: Session, order: Order) -> None:
    """Points are earned on delivery, so a cancelled order can never leave spendable points behind."""
    if order.loyalty_points_earned and not has_transaction(db, order.user_id, "earn_purchase", order.id):
        apply_reward_transaction(
            db, order.user_id, order.loyalty_points_earned, "earn_purchase", f"Earned from order {order.order_number}", order.id
        )
        create_notification(
            db, order.user_id, "loyalty", f"You earned {order.loyalty_points_earned} points",
            f"Your points for order {order.order_number} are ready to spend.", "/loyalty", email=False,
        )
    buyer = db.get(User, order.user_id)
    if buyer.referred_by_id and not has_transaction(db, buyer.referred_by_id, "referral", buyer.id):
        apply_reward_transaction(db, buyer.referred_by_id, 250, "referral", f"{buyer.full_name} completed their first order", buyer.id)
        create_notification(
            db, buyer.referred_by_id, "loyalty", "Referral reward earned",
            f"{buyer.full_name} received their first order, so 250 points are yours.", "/loyalty",
        )


def delivered_at(order: Order) -> datetime | None:
    for entry in reversed(order.status_history or []):
        if entry["status"] == "delivered":
            return as_utc(datetime.fromisoformat(entry["at"]))
    return None


def request_return(db: Session, order: Order, request_type: str, reason: str, details: str, item_id: str | None, variant_id: str | None) -> ReturnRequest:
    if order.status != "delivered":
        raise HTTPException(status_code=409, detail="Returns and exchanges open once your order is delivered.")
    delivered = delivered_at(order)
    if delivered and utcnow() - delivered > timedelta(days=settings.RETURN_WINDOW_DAYS):
        raise HTTPException(status_code=409, detail=f"The {settings.RETURN_WINDOW_DAYS}-day return window for this order has closed.")
    if request_type == "exchange":
        item = next((i for i in order.items if i.id == item_id), None)
        variant = db.get(ProductVariant, variant_id) if variant_id else None
        if not item or not variant or not variant.is_active or variant.product_id != item.product_id:
            raise HTTPException(status_code=400, detail="Choose the piece to exchange and its new size or colour.")
        if variant.id == item.variant_id:
            raise HTTPException(status_code=400, detail="Choose a different size or colour from the one you received.")
        if not variant.inventory or variant.inventory.available < item.quantity:
            raise HTTPException(status_code=409, detail="That size and colour is out of stock right now.")
    else:
        item_id = variant_id = None
    request = ReturnRequest(
        order_id=order.id, user_id=order.user_id, request_type=request_type, reason=reason, details=details,
        exchange_item_id=item_id, exchange_variant_id=variant_id,
    )
    db.add(request)
    order.status = "return_requested"
    add_history(order, "return_requested", f"{request_type.title()} requested: {reason}")
    create_notification(
        db, order.user_id, "order", f"{request_type.title()} request received: {order.order_number}",
        "Our team is reviewing your request.", f"/orders?order={order.id}",
    )
    return request


RETURN_TRANSITIONS = {
    "requested": {"approved", "rejected"},
    "approved": {"picked_up"},
    "picked_up": {"refunded", "completed"},
}


def advance_return(db: Session, request: ReturnRequest, status: str, note: str) -> Refund | None:
    order = lock_order(db, request.order_id)
    db.refresh(request)
    final = "completed" if request.request_type == "exchange" else "refunded"
    if status not in RETURN_TRANSITIONS.get(request.status, set()) or (request.status == "picked_up" and status != final):
        raise HTTPException(status_code=409, detail=f"A {request.request_type} that is {request.status.replace('_', ' ')} cannot be marked {status.replace('_', ' ')}.")
    request.status = status
    request.admin_note = note
    refund = None
    if status == "rejected":
        order.status = "delivered"
        add_history(order, "return_rejected", note or "Request declined")
    elif status == "refunded":
        order.status = "refunded"
        add_history(order, "returned", "Return received")
        _restock_items(db, order)
        _adjust_sold_counts(db, order, -1)
        _undo_points(db, order)
        refund = start_refund(db, order, request.reason)
    elif status == "completed":
        _complete_exchange(db, order, request)
    create_notification(
        db, order.user_id, "order", f"{request.request_type.title()} {status.replace('_', ' ')}: {order.order_number}",
        note or f"Your {request.request_type} request is now {status.replace('_', ' ')}.", f"/orders?order={order.id}",
    )
    return refund


def _complete_exchange(db: Session, order: Order, request: ReturnRequest) -> None:
    item: OrderItem | None = db.get(OrderItem, request.exchange_item_id) if request.exchange_item_id else None
    variant = db.get(ProductVariant, request.exchange_variant_id) if request.exchange_variant_id else None
    if not item or not variant:
        raise HTTPException(status_code=409, detail="The replacement piece no longer exists. Reject the exchange or refund the order.")
    stock = lock_inventory(db, [v for v in (item.variant_id, variant.id) if v])
    if variant.id not in stock or stock[variant.id].available < item.quantity:
        raise HTTPException(status_code=409, detail="The replacement is out of stock.")
    set_stock(db, stock[variant.id], stock[variant.id].quantity - item.quantity)
    if item.variant_id in stock:
        set_stock(db, stock[item.variant_id], stock[item.variant_id].quantity + item.quantity)
    old = f"{item.size} / {item.color}"
    item.variant_id, item.sku, item.size, item.color = variant.id, variant.sku, variant.size, variant.color
    order.status = "delivered"
    add_history(order, "exchanged", f"{item.product_name}: {old} exchanged for {variant.size} / {variant.color}")


def expire_unpaid_orders(db: Session) -> int:
    """Release stock held by abandoned online checkouts, after checking the gateway one last time."""
    cutoff = utcnow() - timedelta(minutes=settings.UNPAID_ORDER_TTL_MINUTES)
    ids = [row.id for row in db.query(Order.id).filter(Order.status == "pending_payment", Order.created_at < cutoff).limit(100)]
    expired = 0
    for order_id in ids:
        payment = db.query(Payment).filter(Payment.order_id == order_id, Payment.provider == "razorpay").first()
        if payment and settings.razorpay_configured:
            try:
                captured = razorpay_service.find_captured_payment(payment.provider_order_id, payment.amount)
            except Exception as exc:
                logger.warning("Could not reconcile order %s: %s", order_id, type(exc).__name__)
                continue
            if captured:
                record_payment(db, payment, captured["id"], captured.get("method"), "reconciliation")
                db.commit()
                continue
        order = lock_order(db, order_id)
        if order.status == "pending_payment":
            cancel_order(db, order, "Payment was not completed in time")
            expired += 1
        db.commit()
    return expired

