"""The single source of truth for what a bag costs. Cart, checkout preview and order placement all use it."""
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import as_utc, utcnow
from app.models.catalog import Collection, Product, ProductVariant
from app.models.commerce import CartItem, Coupon, CouponUsage
from app.models.user import User
from app.services.loyalty_service import TIER_BENEFITS, TIER_RANK, get_or_create_reward_account

ZERO = Decimal("0.00")
MAX_REDEEM_SHARE = Decimal("0.25")


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def unit_price(product: Product, variant: Optional[ProductVariant] = None) -> Decimal:
    if variant is not None and variant.price_override is not None:
        return money(variant.price_override)
    return money(product.discount_price if product.discount_price is not None else product.price)


def collection_is_live(collection: Optional[Collection]) -> bool:
    return not collection or not collection.launch_at or as_utc(collection.launch_at) <= utcnow()


def has_early_access(collection: Collection, user: Optional[User]) -> bool:
    if not collection.early_access_tier or not user or not user.reward_account:
        return False
    return TIER_RANK.get(user.reward_account.tier, 0) >= TIER_RANK.get(collection.early_access_tier, 99)


def ensure_purchasable(product: Product, user: User) -> None:
    if not product.is_active:
        raise HTTPException(status_code=409, detail=f"{product.name} is no longer available.")
    collection = product.collection
    if collection_is_live(collection) or has_early_access(collection, user):
        return
    launch = as_utc(collection.launch_at).strftime("%d %b %Y")
    tier = f" {collection.early_access_tier} members can shop it early." if collection.early_access_tier else ""
    raise HTTPException(status_code=409, detail=f"{product.name} launches with {collection.name} on {launch}.{tier}")


def gst_rate_for(product: Product, net_unit_price: Decimal) -> Decimal:
    if product.gst_rate is not None:
        return Decimal(str(product.gst_rate))
    return settings.GST_RATE_LOW if net_unit_price <= settings.GST_SLAB_THRESHOLD else settings.GST_RATE_HIGH


def evaluate_coupon(db: Session, code: str, user_id: str, subtotal: Decimal, lock: bool = False) -> tuple[Optional[Coupon], Decimal, bool, str]:
    """Returns (coupon or None, discount, unlocks free shipping, message)."""
    if not code:
        return None, ZERO, False, ""
    query = db.query(Coupon).filter(Coupon.code == code.strip().upper(), Coupon.is_active.is_(True))
    if lock:
        query = query.with_for_update().populate_existing()
    coupon = query.first()
    if not coupon:
        return None, ZERO, False, "Coupon code not found or inactive."
    now = utcnow()
    if coupon.starts_at and as_utc(coupon.starts_at) > now:
        return None, ZERO, False, "This coupon is not active yet."
    if coupon.expires_at and as_utc(coupon.expires_at) < now:
        return None, ZERO, False, "This coupon has expired."
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        return None, ZERO, False, "Coupon usage limit has been reached."
    used = db.query(CouponUsage).filter(CouponUsage.coupon_id == coupon.id, CouponUsage.user_id == user_id).count()
    if used >= coupon.per_user_limit:
        return None, ZERO, False, "You have already used this coupon."
    if subtotal < coupon.min_order_amount:
        return None, ZERO, False, f"Minimum order value of ₹{coupon.min_order_amount:,.0f} required."

    if coupon.discount_type == "percent":
        discount = subtotal * Decimal(str(coupon.discount_value)) / 100
        if coupon.max_discount_amount is not None:
            discount = min(discount, Decimal(str(coupon.max_discount_amount)))
        return coupon, money(min(discount, subtotal)), False, f"{coupon.discount_value.normalize():f}% off applied"
    if coupon.discount_type == "fixed":
        discount = money(min(subtotal, Decimal(str(coupon.discount_value))))
        return coupon, discount, False, f"₹{discount:,.0f} discount applied"
    return coupon, ZERO, True, "Complimentary shipping unlocked"


@dataclass
class PricedLine:
    item: CartItem
    unit_price: Decimal
    line_total: Decimal
    gst_rate: Decimal = ZERO
    tax_amount: Decimal = ZERO


@dataclass
class Quote:
    lines: list[PricedLine] = field(default_factory=list)
    subtotal: Decimal = ZERO
    coupon: Optional[Coupon] = None
    coupon_message: str = ""
    coupon_discount: Decimal = ZERO
    max_redeemable_points: int = 0
    points_used: int = 0
    loyalty_discount: Decimal = ZERO
    tax: Decimal = ZERO
    shipping: Decimal = ZERO
    free_standard_shipping: bool = False
    tier: str = "Bronze"

    @property
    def net_goods(self) -> Decimal:
        return self.subtotal - self.coupon_discount - self.loyalty_discount

    @property
    def total(self) -> Decimal:
        return self.net_goods + self.tax + self.shipping


def build_quote(
    db: Session,
    user: User,
    items: list[CartItem],
    coupon_code: Optional[str] = None,
    delivery_option: str = "standard",
    redeem_points: int = 0,
    lock_coupon: bool = False,
) -> Quote:
    q = Quote()
    for item in items:
        price = unit_price(item.product, item.variant)
        q.lines.append(PricedLine(item=item, unit_price=price, line_total=price * item.quantity))
    q.subtotal = sum((line.line_total for line in q.lines), ZERO)
    if not q.lines:
        return q

    q.coupon, q.coupon_discount, coupon_free_shipping, q.coupon_message = evaluate_coupon(
        db, coupon_code or "", user.id, q.subtotal, lock=lock_coupon
    )

    account = get_or_create_reward_account(db, user.id)
    q.tier = account.tier
    cap = int((q.subtotal - q.coupon_discount) * MAX_REDEEM_SHARE)
    q.max_redeemable_points = max(0, min(int(account.points_balance), cap))
    q.points_used = min(max(0, redeem_points), q.max_redeemable_points)
    q.loyalty_discount = money(q.points_used)  # 1 point = ₹1

    # Spread the discount over the lines so each piece is taxed at the slab of what it actually sold for.
    discount = q.coupon_discount + q.loyalty_discount
    remaining = discount
    for index, line in enumerate(q.lines):
        if index == len(q.lines) - 1:
            share = remaining
        else:
            share = money(discount * line.line_total / q.subtotal) if q.subtotal else ZERO
            remaining -= share
        net = line.line_total - share
        line.gst_rate = gst_rate_for(line.item.product, net / line.item.quantity)
        line.tax_amount = money(net * line.gst_rate)
    q.tax = sum((line.tax_amount for line in q.lines), ZERO)

    q.free_standard_shipping = q.subtotal >= settings.FREE_SHIPPING_THRESHOLD or coupon_free_shipping
    if delivery_option == "express":
        free = coupon_free_shipping or TIER_BENEFITS[q.tier]["free_express"]
        q.shipping = ZERO if free else money(settings.EXPRESS_SHIPPING_FEE)
    else:
        q.shipping = ZERO if q.free_standard_shipping else money(settings.STANDARD_SHIPPING_FEE)
    return q


def serialize_quote(q: Quote) -> dict:
    return {
        "items": [
            {
                "id": line.item.id,
                "product_id": line.item.product_id,
                "slug": line.item.product.slug,
                "name": line.item.product.name,
                "brand": line.item.product.brand,
                "variant_id": line.item.variant_id,
                "sku": line.item.variant.sku,
                "size": line.item.variant.size,
                "color": line.item.variant.color,
                "color_hex": line.item.variant.color_hex,
                "image_url": line.item.product.images[0].url if line.item.product.images else None,
                "unit_price": float(line.unit_price),
                "quantity": line.item.quantity,
                "line_total": float(line.line_total),
                "gst_rate": float(line.gst_rate),
                "available_stock": line.item.variant.inventory.available if line.item.variant.inventory else 0,
                "in_stock": bool(line.item.variant.inventory and line.item.variant.inventory.available >= line.item.quantity),
            }
            for line in q.lines
        ],
        "item_count": sum(line.item.quantity for line in q.lines),
        "subtotal": float(q.subtotal),
        "coupon_code": q.coupon.code if q.coupon else None,
        "coupon_message": q.coupon_message,
        "discount_amount": float(q.coupon_discount),
        "loyalty_discount": float(q.loyalty_discount),
        "points_used": q.points_used,
        "max_redeemable_points": q.max_redeemable_points,
        "tax_amount": float(q.tax),
        "shipping_amount": float(q.shipping),
        "free_shipping_threshold": float(settings.FREE_SHIPPING_THRESHOLD),
        "free_shipping_eligible": q.free_standard_shipping,
        "amount_to_free_shipping": float(max(ZERO, settings.FREE_SHIPPING_THRESHOLD - q.subtotal)),
        "total": float(q.total),
    }
