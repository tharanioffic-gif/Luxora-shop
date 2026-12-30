import secrets

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_current_user
from app.api.routes.cart import get_or_create_cart, load_cart_items
from app.core.config import settings
from app.core.database import get_db
from app.core.security import as_utc, sanitize_text
from app.models.catalog import ProductVariant
from app.models.commerce import CouponUsage, Order, OrderItem, Payment
from app.models.user import Address, User
from app.schemas.commerce import CancelOrderIn, CheckoutIn, QuoteIn, ReturnRequestIn
from app.services import razorpay_service
from app.services.invoice_service import render_invoice_html
from app.services.loyalty_service import apply_reward_transaction, calculate_earned_points
from app.services.order_service import (
    add_history,
    cancel_order,
    confirm_order,
    lock_inventory,
    lock_order,
    process_refund,
    request_return,
)
from app.services.pricing_service import build_quote, ensure_purchasable, serialize_quote

router = APIRouter(prefix="/orders", tags=["Orders & Checkout"])

ORDER_OPTIONS = (selectinload(Order.items), selectinload(Order.return_requests), selectinload(Order.payments).selectinload(Payment.refunds))


def serialize_order(o: Order) -> dict:
    return {
        "id": o.id,
        "order_number": o.order_number,
        "status": o.status,
        "payment_method": o.payment_method,
        "payment_status": o.payment_status,
        "delivery_option": o.delivery_option,
        "shipping_address": o.shipping_address,
        "coupon_code": o.coupon_code,
        "subtotal": float(o.subtotal),
        "discount_amount": float(o.discount_amount),
        "loyalty_discount": float(o.loyalty_discount),
        "loyalty_points_used": o.loyalty_points_used,
        "loyalty_points_earned": o.loyalty_points_earned,
        "shipping_amount": float(o.shipping_amount),
        "tax_amount": float(o.tax_amount),
        "total_amount": float(o.total_amount),
        "tracking_number": o.tracking_number,
        "notes": o.notes,
        "status_history": o.status_history or [],
        "cancelled_reason": o.cancelled_reason,
        "created_at": as_utc(o.created_at),
        "refunds": [
            {"id": r.id, "amount": float(r.amount), "status": r.status, "reason": r.reason, "created_at": as_utc(r.created_at)}
            for p in o.payments for r in p.refunds
        ],
        "items": [
            {
                "id": i.id,
                "product_id": i.product_id,
                "variant_id": i.variant_id,
                "product_name": i.product_name,
                "sku": i.sku,
                "size": i.size,
                "color": i.color,
                "image_url": i.image_url,
                "unit_price": float(i.unit_price),
                "quantity": i.quantity,
                "line_total": float(i.line_total),
            }
            for i in o.items
        ],
        "return_requests": [
            {
                "id": r.id,
                "request_type": r.request_type,
                "reason": r.reason,
                "details": r.details,
                "status": r.status,
                "admin_note": r.admin_note,
                "exchange_item_id": r.exchange_item_id,
                "exchange_variant_id": r.exchange_variant_id,
                "created_at": r.created_at,
            }
            for r in o.return_requests
        ],
    }


@router.get("/config")
def checkout_config():
    return {
        "currency": settings.CURRENCY,
        "free_shipping_threshold": float(settings.FREE_SHIPPING_THRESHOLD),
        "standard_shipping_fee": float(settings.STANDARD_SHIPPING_FEE),
        "express_shipping_fee": float(settings.EXPRESS_SHIPPING_FEE),
        "cod_enabled": settings.COD_ENABLED,
        "return_window_days": settings.RETURN_WINDOW_DAYS,
        "razorpay_configured": settings.razorpay_configured,
        "razorpay_key_id": settings.RAZORPAY_KEY_ID if settings.razorpay_configured else None,
    }


@router.post("/quote")
def checkout_quote(payload: QuoteIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Exactly what checkout will charge, computed by the same code."""
    cart = get_or_create_cart(db, user.id)
    db.commit()
    return serialize_quote(build_quote(db, user, load_cart_items(db, cart), cart.coupon_code, payload.delivery_option, payload.redeem_points))


def _razorpay_details(payment: Payment) -> dict:
    return {
        "key_id": settings.RAZORPAY_KEY_ID,
        "order_id": payment.provider_order_id,
        "amount": razorpay_service.to_paise(payment.amount),
        "currency": payment.currency,
    }


def _load(db: Session, order_id: str, user_id: str) -> Order:
    order = db.query(Order).options(*ORDER_OPTIONS).filter(Order.id == order_id, Order.user_id == user_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    return order


@router.post("/checkout", status_code=status.HTTP_201_CREATED)
def checkout(payload: CheckoutIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.payment_method == "cod" and not settings.COD_ENABLED:
        raise HTTPException(status_code=400, detail="Cash on delivery is not available right now.")
    if payload.payment_method == "razorpay" and not settings.razorpay_configured:
        raise HTTPException(status_code=503, detail="Online payment is not available right now.")

    address = db.query(Address).filter(Address.id == payload.address_id, Address.user_id == user.id).first()
    if not address:
        raise HTTPException(status_code=404, detail="Selected delivery address not found.")

    cart = get_or_create_cart(db, user.id)
    items = load_cart_items(db, cart)
    if not items:
        raise HTTPException(status_code=400, detail="Your shopping bag is empty.")

    # Lock stock first; from here until commit nobody else can sell these units.
    stock = lock_inventory(db, [i.variant_id for i in items])
    for item in items:
        ensure_purchasable(item.product, user)
        if item.variant_id not in stock or stock[item.variant_id].available < item.quantity:
            raise HTTPException(status_code=409, detail=f"{item.product.name} ({item.variant.size} / {item.variant.color}) no longer has enough stock.")

    coupon_code = payload.coupon_code or cart.coupon_code
    quote = build_quote(db, user, items, coupon_code, payload.delivery_option, payload.redeem_points, lock_coupon=True)
    if coupon_code and not quote.coupon:
        # Never quietly charge more than the customer was shown.
        raise HTTPException(status_code=409, detail=f"{quote.coupon_message} Remove the coupon to continue.")
    if quote.points_used < payload.redeem_points:
        raise HTTPException(status_code=409, detail="Your points balance has changed. Please review your order.")

    order = Order(
        order_number=f"LUX-{secrets.token_hex(4).upper()}",
        user_id=user.id,
        status="pending_payment",
        payment_method=payload.payment_method,
        payment_status="pending",
        delivery_option=payload.delivery_option,
        shipping_address={
            field: getattr(address, field)
            for field in ("label", "recipient_name", "phone", "line1", "line2", "city", "state", "postal_code", "country")
        },
        coupon_code=quote.coupon.code if quote.coupon else None,
        subtotal=quote.subtotal,
        discount_amount=quote.coupon_discount,
        loyalty_discount=quote.loyalty_discount,
        loyalty_points_used=quote.points_used,
        loyalty_points_earned=calculate_earned_points(quote.net_goods, quote.tier),
        shipping_amount=quote.shipping,
        tax_amount=quote.tax,
        total_amount=quote.total,
        notes=sanitize_text(payload.notes) or "",
        status_history=[],
    )
    add_history(order, "placed", "Order placed")
    db.add(order)
    db.flush()

    for line in quote.lines:
        item = line.item
        stock[item.variant_id].quantity -= item.quantity
        order.items.append(OrderItem(
            product_id=item.product_id,
            variant_id=item.variant_id,
            product_name=item.product.name,
            sku=item.variant.sku,
            size=item.variant.size,
            color=item.variant.color,
            image_url=item.product.images[0].url if item.product.images else None,
            unit_price=line.unit_price,
            quantity=item.quantity,
            line_total=line.line_total,
            gst_rate=line.gst_rate,
            tax_amount=line.tax_amount,
        ))
    if quote.coupon:
        quote.coupon.used_count += 1
        db.add(CouponUsage(coupon_id=quote.coupon.id, user_id=user.id, order_id=order.id, discount_applied=quote.coupon_discount))
    if quote.points_used:
        apply_reward_transaction(db, user.id, -quote.points_used, "redeem", f"Redeemed on order {order.order_number}", order.id)

    payment = Payment(order_id=order.id, provider=payload.payment_method, amount=quote.total, currency=settings.CURRENCY, status="created")
    if payload.payment_method == "cod":
        payment.method = "cod"
        confirm_order(db, order, "Cash on delivery order confirmed")
    else:
        try:
            gateway_order = razorpay_service.create_razorpay_order(quote.total, order.order_number, {"order_id": order.id})
        except Exception:
            db.rollback()
            raise HTTPException(status_code=502, detail="We could not reach the payment provider. You have not been charged; please try again.")
        payment.provider_order_id = gateway_order["id"]
    db.add(payment)
    db.commit()
    return {
        "order": serialize_order(_load(db, order.id, user.id)),
        "razorpay": _razorpay_details(payment) if payload.payment_method == "razorpay" else None,
    }


@router.post("/{order_id}/pay")
def resume_payment(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Lets a customer finish paying for an order they left at the payment screen."""
    order = _load(db, order_id, user.id)
    payment = next((p for p in order.payments if p.provider == "razorpay"), None)
    if order.status != "pending_payment" or not payment:
        raise HTTPException(status_code=409, detail="This order is not waiting for payment.")
    return {"order": serialize_order(order), "razorpay": _razorpay_details(payment)}


@router.get("")
def list_my_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = db.query(Order).options(*ORDER_OPTIONS).filter(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(100).all()
    return [serialize_order(o) for o in orders]


@router.get("/{order_id}")
def get_order_detail(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return serialize_order(_load(db, order_id, user.id))


@router.get("/{order_id}/exchange-options/{item_id}")
def exchange_options(order_id: str, item_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = next((i for i in _load(db, order_id, user.id).items if i.id == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")
    variants = (
        db.query(ProductVariant)
        .options(joinedload(ProductVariant.inventory))
        .filter(ProductVariant.product_id == item.product_id, ProductVariant.is_active.is_(True), ProductVariant.id != item.variant_id)
        .all()
    )
    return [
        {"id": v.id, "size": v.size, "color": v.color}
        for v in variants if v.inventory and v.inventory.available >= item.quantity
    ]


@router.get("/{order_id}/invoice", response_class=HTMLResponse)
def download_invoice(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = _load(db, order_id, user.id)
    return Response(
        content=render_invoice_html(order),
        media_type="text/html",
        headers={"Content-Disposition": f'attachment; filename="LUXORA-{order.order_number}.html"'},
    )


@router.post("/{order_id}/cancel")
def cancel_my_order(order_id: str, payload: CancelOrderIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = lock_order(db, order_id, user.id)
    refund = cancel_order(db, order, sanitize_text(payload.reason) or "Cancelled by customer")
    db.commit()
    if refund:
        process_refund(db, refund.id)
    return {"message": "Order cancelled." + (" Your refund has been started." if refund else ""), "order": serialize_order(_load(db, order_id, user.id))}


@router.post("/{order_id}/returns", status_code=status.HTTP_201_CREATED)
def create_return(order_id: str, payload: ReturnRequestIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    order = lock_order(db, order_id, user.id)
    rr = request_return(
        db, order, payload.request_type, sanitize_text(payload.reason) or "", sanitize_text(payload.details) or "", payload.item_id, payload.variant_id
    )
    db.commit()
    return {"id": rr.id, "status": rr.status, "message": "Your request has been submitted."}
