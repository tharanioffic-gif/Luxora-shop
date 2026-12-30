"""Reporting. Every number is derived from order rows; a sale is an order that was paid for or is COD in progress."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.security import as_utc, utcnow
from app.models.catalog import Category, Inventory, Product, ProductVariant
from app.models.commerce import Coupon, CouponUsage, Order, OrderItem
from app.models.user import Role, User
from app.services.order_service import SOLD_STATUSES

IST = timezone(timedelta(hours=5, minutes=30))
PERIODS = {"daily": 30, "weekly": 7 * 12, "monthly": 365, "annual": 365 * 5}


def _bucket(moment: datetime, period: str) -> str:
    local = as_utc(moment).astimezone(IST)
    if period == "daily":
        return local.strftime("%Y-%m-%d")
    if period == "weekly":
        return (local - timedelta(days=local.weekday())).strftime("%Y-%m-%d")
    return local.strftime("%Y-%m" if period == "monthly" else "%Y")


def _empty_buckets(period: str, since: datetime) -> list[str]:
    keys, day = [], since
    while day <= utcnow():
        keys.append(_bucket(day, period))
        day += timedelta(days=1)
    return list(dict.fromkeys(keys))


def _sold(query, since: datetime | None = None):
    query = query.filter(Order.status.in_(SOLD_STATUSES))
    return query.filter(Order.created_at >= since) if since else query


def sales_series(db: Session, period: str) -> list[dict[str, Any]]:
    since = utcnow() - timedelta(days=PERIODS[period] - 1)
    rows = _sold(db.query(Order.created_at, Order.total_amount), since).all()
    totals: dict[str, list[float]] = {key: [0, 0.0] for key in _empty_buckets(period, since)}
    for created_at, total in rows:
        entry = totals.setdefault(_bucket(created_at, period), [0, 0.0])
        entry[0] += 1
        entry[1] += float(total)
    if period == "annual":
        # Do not pad with years before the store existed.
        first = next((k for k, v in totals.items() if v[0]), None)
        totals = {k: v for k, v in totals.items() if first is None or k >= first}
    return [{"period": k, "orders": int(v[0]), "revenue": round(v[1], 2)} for k, v in sorted(totals.items())]


def product_performance(db: Session, limit: int | None = None) -> list[dict[str, Any]]:
    query = (
        _sold(
            db.query(
                OrderItem.product_id, OrderItem.product_name,
                func.sum(OrderItem.quantity), func.sum(OrderItem.line_total), func.count(func.distinct(Order.id)),
            ).join(Order, Order.id == OrderItem.order_id)
        )
        .group_by(OrderItem.product_id, OrderItem.product_name)
        .order_by(func.sum(OrderItem.line_total).desc())
    )
    return [
        {"id": pid, "name": name, "units_sold": int(units), "revenue": float(revenue), "orders": orders}
        for pid, name, units, revenue, orders in (query.limit(limit) if limit else query).all()
    ]


def category_performance(db: Session) -> list[dict[str, Any]]:
    rows = (
        _sold(
            db.query(Category.name, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total))
            .select_from(OrderItem)
            .join(Order, Order.id == OrderItem.order_id)
            .join(Product, Product.id == OrderItem.product_id)
            .join(Category, Category.id == Product.category_id)
        )
        .group_by(Category.name)
        .order_by(func.sum(OrderItem.line_total).desc())
        .all()
    )
    return [{"category": name, "units_sold": int(units), "revenue": float(revenue)} for name, units, revenue in rows]


def coupon_performance(db: Session) -> list[dict[str, Any]]:
    rows = (
        db.query(Coupon.code, Coupon.discount_type, Coupon.is_active, func.count(CouponUsage.id),
                 func.coalesce(func.sum(CouponUsage.discount_applied), 0), func.coalesce(func.sum(Order.total_amount), 0))
        .outerjoin(CouponUsage, CouponUsage.coupon_id == Coupon.id)
        .outerjoin(Order, (Order.id == CouponUsage.order_id) & Order.status.in_(SOLD_STATUSES))
        .group_by(Coupon.code, Coupon.discount_type, Coupon.is_active)
        .order_by(func.count(CouponUsage.id).desc())
        .all()
    )
    return [
        {"code": code, "type": kind, "active": active, "uses": uses, "discount_given": float(discount), "revenue": float(revenue)}
        for code, kind, active, uses, discount, revenue in rows
    ]


def inventory_report(db: Session, low_only: bool = False) -> list[dict[str, Any]]:
    query = (
        db.query(Inventory)
        .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
        .join(Product, Product.id == ProductVariant.product_id)
        .options(joinedload(Inventory.variant).joinedload(ProductVariant.product))
        .filter(Product.is_active.is_(True), ProductVariant.is_active.is_(True))
        .order_by(Inventory.quantity, Product.name)
    )
    if low_only:
        query = query.filter(Inventory.quantity - Inventory.reserved_quantity <= Inventory.low_stock_threshold)
    return [
        {
            "product_id": i.variant.product_id,
            "product_name": i.variant.product.name,
            "variant_id": i.variant_id,
            "sku": i.variant.sku,
            "size": i.variant.size,
            "color": i.variant.color,
            "available": i.available,
            "threshold": i.low_stock_threshold,
        }
        for i in query.all()
    ]


def customer_metrics(db: Session) -> dict[str, Any]:
    per_customer = _sold(db.query(Order.user_id, func.count(Order.id))).group_by(Order.user_id).all()
    buyers = len(per_customer)
    repeat = sum(1 for _, n in per_customer if n > 1)

    # Retention: of customers who bought in the previous 90 days, how many bought again in the last 90.
    now = utcnow()
    recent = {u for (u,) in _sold(db.query(Order.user_id), now - timedelta(days=90)).distinct()}
    previous = {
        u for (u,) in _sold(db.query(Order.user_id), now - timedelta(days=180)).filter(Order.created_at < now - timedelta(days=90)).distinct()
    }
    return {
        "buyers": buyers,
        "repeat_buyers": repeat,
        "repeat_purchase_rate": round(repeat / buyers * 100, 1) if buyers else 0.0,
        "retention_rate_90d": round(len(previous & recent) / len(previous) * 100, 1) if previous else None,
    }


def customer_growth(db: Session) -> list[dict[str, Any]]:
    since = utcnow() - timedelta(days=364)
    counts: dict[str, int] = defaultdict(int, {k: 0 for k in _empty_buckets("monthly", since)})
    rows = db.query(User.created_at).join(Role).filter(Role.name == "customer", User.created_at >= since)
    for (created_at,) in rows:
        counts[_bucket(created_at, "monthly")] += 1
    return [{"period": k, "customers": v} for k, v in sorted(counts.items())]


def overview(db: Session) -> dict[str, Any]:
    by_status = dict(db.query(Order.status, func.count(Order.id)).group_by(Order.status).all())
    sales, revenue = _sold(db.query(func.count(Order.id), func.coalesce(func.sum(Order.total_amount), 0))).one()
    units = _sold(db.query(func.coalesce(func.sum(OrderItem.quantity), 0)).join(Order, Order.id == OrderItem.order_id)).scalar()
    customers = db.query(func.count(User.id)).join(Role).filter(Role.name == "customer").scalar()
    metrics = customer_metrics(db)
    return {
        "metrics": {
            "total_sales": int(units),
            "total_revenue": float(revenue),
            "total_customers": customers,
            "total_orders": sum(by_status.values()),
            "pending_orders": sum(by_status.get(s, 0) for s in ("pending_payment", "confirmed", "processing", "packed")),
            "cancelled_orders": by_status.get("cancelled", 0),
            "average_order_value": round(float(revenue) / sales, 2) if sales else 0.0,
            "repeat_purchase_rate": metrics["repeat_purchase_rate"],
            "retention_rate_90d": metrics["retention_rate_90d"],
        },
        "best_selling_products": product_performance(db, limit=6),
        "low_stock_products": inventory_report(db, low_only=True)[:15],
        "monthly_revenue": sales_series(db, "monthly"),
        "daily_sales": sales_series(db, "daily"),
        "customer_growth": customer_growth(db),
        "category_performance": category_performance(db),
    }
