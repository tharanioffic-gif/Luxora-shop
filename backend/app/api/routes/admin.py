import csv
import html
import io
import re
from decimal import Decimal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import desc, func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import require_admin, require_moderator
from app.api.routes.catalog import serialize_product
from app.api.routes.orders import ORDER_OPTIONS, serialize_order
from app.api.routes.reviews import recompute_product_rating
from app.core.config import settings
from app.core.database import get_db
from app.core.security import as_utc, sanitize_text, utcnow, validate_upload_file
from app.models.catalog import Category, Collection, Inventory, Product, ProductImage, ProductVariant, SizeChart
from app.models.commerce import CartItem, Coupon, Order, Refund, ReturnRequest
from app.models.community import AuditLog, CommunityComment, CommunityPost, NewsletterCampaign, NewsletterSubscription, PostReport
from app.models.engagement import Review, RewardTransaction
from app.models.user import RefreshToken, Role, User
from app.schemas.catalog import CategoryIn, CollectionIn, ProductIn, SizeChartIn
from app.schemas.community import (
    CampaignIn,
    CouponCreateIn,
    CustomerUpdateIn,
    LoyaltyAdjustIn,
    OrderStatusUpdateIn,
    ReturnUpdateIn,
    StockUpdateIn,
)
from app.services import analytics_service as analytics
from app.services.cloudinary_service import upload_media
from app.services.loyalty_service import apply_reward_transaction, get_or_create_reward_account
from app.services.notification_service import create_notification, log_audit, notify_price_drop, queue_email
from app.services.order_service import (
    ADMIN_CANCELLABLE,
    advance_order,
    advance_return,
    cancel_order,
    complete_refund,
    lock_inventory,
    lock_order,
    process_refund,
    set_stock,
)
from app.services.pricing_service import unit_price

router = APIRouter(prefix="/admin", tags=["Admin Dashboard & Analytics"])


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


def _unique_slug(db: Session, model, name: str) -> str:
    base, slug, n = _slugify(name), _slugify(name), 2
    while db.query(model.id).filter(model.slug == slug).first():
        slug, n = f"{base}-{n}", n + 1
    return slug


def _find(db: Session, model, entity_id: str, label: str):
    entity = db.get(model, entity_id)
    if not entity:
        raise HTTPException(status_code=404, detail=f"{label} not found.")
    return entity


# ---------- Overview & analytics ----------
@router.get("/overview")
def dashboard_overview(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return analytics.overview(db)


@router.get("/analytics")
def analytics_report(
    period: str = Query(default="monthly", pattern="^(daily|weekly|monthly|annual)$"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return {
        "period": period,
        "sales": analytics.sales_series(db, period),
        "products": analytics.product_performance(db),
        "categories": analytics.category_performance(db),
        "coupons": analytics.coupon_performance(db),
        "customers": analytics.customer_metrics(db),
        "inventory": analytics.inventory_report(db),
    }


def _csv_cell(value):
    # A cell starting with one of these runs as a formula when the file is opened in a spreadsheet.
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def _csv(name: str, rows: list[dict]) -> Response:
    buffer = io.StringIO()
    if rows:
        writer = csv.DictWriter(buffer, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows({k: _csv_cell(v) for k, v in row.items()} for row in rows)
    return Response(
        content="\ufeff" + buffer.getvalue(),  # BOM so Excel reads UTF-8
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="luxora-{name}-{utcnow():%Y%m%d}.csv"'},
    )


@router.get("/reports/{report}.csv")
def export_report(
    report: str,
    period: str = Query(default="daily", pattern="^(daily|weekly|monthly|annual)$"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if report == "orders":
        orders = db.query(Order).options(joinedload(Order.user)).order_by(desc(Order.created_at)).all()
        rows = [
            {
                "order_number": o.order_number,
                "date": as_utc(o.created_at).astimezone(analytics.IST).strftime("%Y-%m-%d %H:%M"),
                "customer": o.user.email,
                "status": o.status,
                "payment_method": o.payment_method,
                "payment_status": o.payment_status,
                "coupon": o.coupon_code or "",
                "subtotal": o.subtotal,
                "discount": o.discount_amount,
                "points_discount": o.loyalty_discount,
                "gst": o.tax_amount,
                "shipping": o.shipping_amount,
                "total": o.total_amount,
            }
            for o in orders
        ]
    else:
        builders = {
            "sales": lambda: analytics.sales_series(db, period),
            "products": lambda: analytics.product_performance(db),
            "categories": lambda: analytics.category_performance(db),
            "coupons": lambda: analytics.coupon_performance(db),
            "inventory": lambda: analytics.inventory_report(db),
            "customers": lambda: [analytics.customer_metrics(db)],
        }
        if report not in builders:
            raise HTTPException(status_code=404, detail="Unknown report.")
        rows = builders[report]()
    log_audit(db, "export_report", "report", report, admin.id, admin.email)
    db.commit()
    return _csv(f"{report}-{period}" if report == "sales" else report, rows)


# ---------- Products ----------
PRODUCT_OPTIONS = (
    joinedload(Product.category),
    joinedload(Product.collection),
    selectinload(Product.images),
    selectinload(Product.variants).joinedload(ProductVariant.inventory),
)


@router.get("/products")
def admin_list_products(q: str = "", admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(Product).options(*PRODUCT_OPTIONS)
    if q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(Product.name.ilike(term), Product.sku.ilike(term)))
    return [serialize_product(p, include_inactive_variants=True) for p in query.order_by(desc(Product.created_at)).limit(500)]


@router.post("/upload-media")
async def admin_upload_media(file: UploadFile = File(...), admin: User = Depends(require_admin)):
    content, ext, media_type = await validate_upload_file(file, allow_video=True)
    url, _ = upload_media(content, ext, folder="products", resource_type=media_type)
    return {"url": url, "media_type": media_type}


def _apply_product(db: Session, p: Product, payload: ProductIn) -> None:
    _find(db, Category, payload.category_id, "Category")
    if payload.collection_id:
        _find(db, Collection, payload.collection_id, "Collection")
    if payload.size_chart_id:
        _find(db, SizeChart, payload.size_chart_id, "Size chart")
    data = payload.model_dump(exclude={"images", "variants"})
    for key, value in data.items():
        if isinstance(value, list):
            value = [str(v).strip().lower() for v in value if str(v).strip()]
        elif isinstance(value, str):
            value = sanitize_text(value)
        setattr(p, key, value)


def _sync_images(p: Product, payload: ProductIn) -> None:
    p.images = [
        ProductImage(url=i.url, alt_text=sanitize_text(i.alt_text) or p.name, color=i.color, is_primary=n == 0, sort_order=n)
        for n, i in enumerate(payload.images)
    ]


def _sync_variants(db: Session, p: Product, payload: ProductIn) -> None:
    existing = {v.id: v for v in p.variants}
    stock = lock_inventory(db, list(existing))
    kept = set()
    for row in payload.variants:
        variant = existing.get(row.id) if row.id else None
        if row.id and not variant:
            raise HTTPException(status_code=400, detail="One of these variants belongs to another product.")
        # A size/colour that was removed earlier comes back to life rather than colliding with itself.
        if not variant:
            variant = next(
                (v for v in existing.values() if v.id not in kept and v.size.lower() == row.size.strip().lower() and v.color.lower() == row.color.strip().lower()),
                None,
            )
        sku = (row.sku or f"{p.sku}-{_slugify(row.size)}-{_slugify(row.color)}").upper()[:80]
        clash = db.query(ProductVariant).filter(ProductVariant.sku == sku).first()
        if clash and clash is not variant:
            raise HTTPException(status_code=409, detail=f"The variant SKU {sku} is already in use.")
        if not variant:
            variant = ProductVariant(product_id=p.id, sku=sku, size=row.size.strip(), color=row.color.strip())
            variant.inventory = Inventory(quantity=row.quantity, low_stock_threshold=row.low_stock_threshold)
            p.variants.append(variant)
        else:
            inventory = stock[variant.id]
            inventory.low_stock_threshold = row.low_stock_threshold
            if inventory.quantity != row.quantity:
                set_stock(db, inventory, row.quantity)
        variant.sku, variant.size, variant.color = sku, row.size.strip(), row.color.strip()
        variant.color_hex, variant.price_override, variant.is_active = row.color_hex, row.price_override, True
        db.flush()
        kept.add(variant.id)
    for variant_id, variant in existing.items():
        if variant_id not in kept:
            # Kept for order history, hidden from sale, and taken out of any bags.
            variant.is_active = False
            db.query(CartItem).filter(CartItem.variant_id == variant_id).delete(synchronize_session=False)


@router.post("/products", status_code=status.HTTP_201_CREATED)
def admin_create_product(payload: ProductIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if db.query(Product.id).filter(Product.sku == payload.sku).first():
        raise HTTPException(status_code=409, detail="A product with this SKU already exists.")
    p = Product(slug=_unique_slug(db, Product, payload.name))
    _apply_product(db, p, payload)
    db.add(p)
    db.flush()
    _sync_images(p, payload)
    _sync_variants(db, p, payload)
    log_audit(db, "create_product", "product", p.id, admin.id, admin.email, {"sku": p.sku, "name": p.name})
    db.commit()
    return serialize_product(p, include_inactive_variants=True)


@router.put("/products/{product_id}")
def admin_update_product(product_id: str, payload: ProductIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    p = _find(db, Product, product_id, "Product")
    clash = db.query(Product.id).filter(Product.sku == payload.sku, Product.id != p.id).first()
    if clash:
        raise HTTPException(status_code=409, detail="A product with this SKU already exists.")
    old_price = unit_price(p)
    _apply_product(db, p, payload)
    _sync_images(p, payload)
    _sync_variants(db, p, payload)
    if p.is_active:
        notify_price_drop(db, p, old_price, unit_price(p))
    log_audit(db, "update_product", "product", p.id, admin.id, admin.email, {"price_from": float(old_price), "price_to": float(unit_price(p))})
    db.commit()
    db.refresh(p)
    return serialize_product(p, include_inactive_variants=True)


@router.delete("/products/{product_id}")
def admin_delete_product(product_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Withdraws the product from sale. The row stays because past orders and invoices refer to it."""
    p = _find(db, Product, product_id, "Product")
    p.is_active = False
    log_audit(db, "archive_product", "product", p.id, admin.id, admin.email, {"name": p.name})
    db.commit()
    return {"message": "Product removed from sale."}


@router.put("/inventory/{variant_id}")
def admin_update_stock(variant_id: str, payload: StockUpdateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    inventory = lock_inventory(db, [variant_id]).get(variant_id)
    if not inventory:
        raise HTTPException(status_code=404, detail="Inventory record not found.")
    before = inventory.quantity
    set_stock(db, inventory, payload.quantity)
    if payload.low_stock_threshold is not None:
        inventory.low_stock_threshold = payload.low_stock_threshold
    log_audit(db, "update_stock", "inventory", variant_id, admin.id, admin.email, {"from": before, "to": payload.quantity})
    db.commit()
    return {"message": "Stock updated.", "quantity": inventory.quantity}


# ---------- Categories, collections, size charts ----------
def _category(c: Category, count: int = 0) -> dict:
    return {"id": c.id, "name": c.name, "slug": c.slug, "description": c.description, "image_url": c.image_url, "sort_order": c.sort_order, "is_active": c.is_active, "product_count": count}


def _collection(c: Collection, count: int = 0) -> dict:
    fields = ("id", "name", "slug", "description", "banner_image_url", "season", "is_exclusive", "is_limited_edition", "is_featured", "early_access_tier", "is_active")
    return {
        **{f: getattr(c, f) for f in fields},
        "launch_at": as_utc(c.launch_at) if c.launch_at else None,
        "ends_at": as_utc(c.ends_at) if c.ends_at else None,
        "product_count": count,
    }


def _size_chart(c: SizeChart, count: int = 0) -> dict:
    return {"id": c.id, "name": c.name, "category_type": c.category_type, "measurements": c.measurements, "fit_notes": c.fit_notes, "product_count": count}


TAXONOMY = {
    "categories": (Category, Product.category_id, _category, "Category"),
    "collections": (Collection, Product.collection_id, _collection, "Collection"),
    "size-charts": (SizeChart, Product.size_chart_id, _size_chart, "Size chart"),
}


def _list_taxonomy(db: Session, kind: str) -> list[dict]:
    model, link, serialize, _ = TAXONOMY[kind]
    counts = dict(db.query(link, func.count(Product.id)).filter(Product.is_active.is_(True)).group_by(link).all())
    return [serialize(row, counts.get(row.id, 0)) for row in db.query(model).order_by(model.name)]


def _save_taxonomy(db: Session, kind: str, admin: User, payload, entity_id: str | None) -> dict:
    model, _, serialize, label = TAXONOMY[kind]
    row = _find(db, model, entity_id, label) if entity_id else model()
    if db.query(model.id).filter(func.lower(model.name) == payload.name.strip().lower(), model.id != (entity_id or "")).first():
        raise HTTPException(status_code=409, detail=f"{label} “{payload.name}” already exists.")
    for key, value in payload.model_dump().items():
        setattr(row, key, sanitize_text(value) if isinstance(value, str) else value)
    if not entity_id:
        if hasattr(model, "slug"):
            row.slug = _unique_slug(db, model, payload.name)
        db.add(row)
    db.flush()
    log_audit(db, f"{'update' if entity_id else 'create'}_{model.__tablename__}", model.__tablename__, row.id, admin.id, admin.email, {"name": row.name})
    db.commit()
    return serialize(row)


@router.get("/categories")
def admin_categories(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _list_taxonomy(db, "categories")


@router.post("/categories", status_code=201)
def create_category(payload: CategoryIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "categories", admin, payload, None)


@router.put("/categories/{entity_id}")
def update_category(entity_id: str, payload: CategoryIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "categories", admin, payload, entity_id)


@router.get("/collections")
def admin_collections(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _list_taxonomy(db, "collections")


@router.post("/collections", status_code=201)
def create_collection(payload: CollectionIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "collections", admin, payload, None)


@router.put("/collections/{entity_id}")
def update_collection(entity_id: str, payload: CollectionIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "collections", admin, payload, entity_id)


@router.get("/size-charts")
def admin_size_charts(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _list_taxonomy(db, "size-charts")


@router.post("/size-charts", status_code=201)
def create_size_chart(payload: SizeChartIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "size-charts", admin, payload, None)


@router.put("/size-charts/{entity_id}")
def update_size_chart(entity_id: str, payload: SizeChartIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_taxonomy(db, "size-charts", admin, payload, entity_id)


@router.delete("/{kind}/{entity_id}")
def delete_taxonomy(kind: str, entity_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if kind not in TAXONOMY:
        raise HTTPException(status_code=404, detail="Not found.")
    model, link, _, label = TAXONOMY[kind]
    row = _find(db, model, entity_id, label)
    in_use = db.query(Product.id).filter(link == entity_id).count()
    if in_use:
        raise HTTPException(status_code=409, detail=f"{label} is used by {in_use} product(s). Move them first, or switch it off instead.")
    log_audit(db, f"delete_{model.__tablename__}", model.__tablename__, entity_id, admin.id, admin.email, {"name": row.name})
    db.delete(row)
    db.commit()
    return {"message": f"{label} deleted."}


# ---------- Orders, returns, refunds ----------
def _admin_order(o: Order) -> dict:
    return {**serialize_order(o), "customer": {"id": o.user_id, "name": o.user.full_name, "email": o.user.email}}


def _load_order(db: Session, order_id: str) -> Order:
    return db.query(Order).options(*ORDER_OPTIONS, joinedload(Order.user)).filter(Order.id == order_id).populate_existing().one()


@router.get("/orders")
def admin_list_orders(q: str = "", status_filter: str = "", admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(Order).join(User, User.id == Order.user_id).options(*ORDER_OPTIONS, joinedload(Order.user))
    if status_filter:
        query = query.filter(Order.status == status_filter)
    if q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(Order.order_number.ilike(term), User.email.ilike(term), User.full_name.ilike(term)))
    return [_admin_order(o) for o in query.order_by(desc(Order.created_at)).limit(200)]


@router.put("/orders/{order_id}/status")
def admin_update_order_status(order_id: str, payload: OrderStatusUpdateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    order = lock_order(db, order_id)
    before = order.status
    note = sanitize_text(payload.note) or ""
    refund = None
    if payload.status == "cancelled":
        refund = cancel_order(db, order, note or "Cancelled by LUXORA", allowed=ADMIN_CANCELLABLE)
    else:
        advance_order(db, order, payload.status, note, sanitize_text(payload.tracking_number))
    log_audit(db, "update_order_status", "order", order.id, admin.id, admin.email, {"from": before, "to": payload.status})
    db.commit()
    if refund:
        process_refund(db, refund.id)
    return _admin_order(_load_order(db, order_id))


@router.get("/returns")
def admin_list_returns(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(ReturnRequest).options(joinedload(ReturnRequest.order).joinedload(Order.user)).order_by(desc(ReturnRequest.created_at)).limit(200).all()
    variants = {v.id: v for v in db.query(ProductVariant).filter(ProductVariant.id.in_([r.exchange_variant_id for r in rows if r.exchange_variant_id]))}
    out = []
    for r in rows:
        v = variants.get(r.exchange_variant_id)
        item = next((i for i in r.order.items if i.id == r.exchange_item_id), None)
        out.append({
            "id": r.id,
            "order_id": r.order_id,
            "order_number": r.order.order_number,
            "customer": r.order.user.full_name,
            "amount": float(r.order.total_amount),
            "request_type": r.request_type,
            "exchange_for": f"{item.product_name}: {v.size} / {v.color}" if v and item else None,
            "reason": r.reason,
            "details": r.details,
            "status": r.status,
            "admin_note": r.admin_note,
            "created_at": r.created_at,
        })
    return out


@router.put("/returns/{return_id}")
def admin_process_return(return_id: str, payload: ReturnUpdateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    request = _find(db, ReturnRequest, return_id, "Return request")
    refund = advance_return(db, request, payload.status, sanitize_text(payload.note) or "")
    log_audit(db, "process_return", "return_request", return_id, admin.id, admin.email, {"status": payload.status})
    db.commit()
    refund_status = process_refund(db, refund.id) if refund else None
    return {"status": payload.status, "refund_status": refund_status}


@router.get("/refunds")
def admin_list_refunds(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(Refund, Order).join(Order, Order.id == Refund.order_id).order_by(desc(Refund.created_at)).limit(200).all()
    return [
        {
            "id": r.id, "order_id": o.id, "order_number": o.order_number, "amount": float(r.amount), "reason": r.reason,
            "payment_method": o.payment_method, "status": r.status, "provider_refund_id": r.provider_refund_id, "created_at": r.created_at,
        }
        for r, o in rows
    ]


@router.post("/refunds/{refund_id}/retry")
def retry_refund(refund_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    refund = _find(db, Refund, refund_id, "Refund")
    if refund.status != "failed":
        raise HTTPException(status_code=409, detail="Only a failed refund can be retried.")
    refund.status = "initiated"
    log_audit(db, "retry_refund", "refund", refund.id, admin.id, admin.email)
    db.commit()
    return {"status": process_refund(db, refund_id)}


@router.post("/refunds/{refund_id}/mark-paid")
def mark_manual_refund_paid(refund_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Cash-on-delivery refunds are paid outside the gateway, for example by bank transfer."""
    refund = _find(db, Refund, refund_id, "Refund")
    if refund.status != "manual":
        raise HTTPException(status_code=409, detail="Only manual refunds can be marked as paid.")
    complete_refund(db, refund, "Refund paid by the LUXORA team")
    log_audit(db, "mark_refund_paid", "refund", refund.id, admin.id, admin.email, {"amount": float(refund.amount)})
    db.commit()
    return {"status": refund.status}


# ---------- Customers ----------
@router.get("/customers")
def admin_list_customers(q: str = "", admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(User).options(joinedload(User.role), joinedload(User.reward_account))
    if q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(User.email.ilike(term), User.full_name.ilike(term), User.phone.ilike(term)))
    users = query.order_by(desc(User.created_at)).limit(200).all()
    stats = {
        uid: (n, float(total))
        for uid, n, total in db.query(Order.user_id, func.count(Order.id), func.coalesce(func.sum(Order.total_amount), 0))
        .filter(Order.user_id.in_([u.id for u in users]), Order.status.in_(analytics.SOLD_STATUSES))
        .group_by(Order.user_id)
    }
    return [
        {
            "id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone,
            "role": u.role.name, "is_active": u.is_active, "is_verified": u.is_verified,
            "tier": u.reward_account.tier if u.reward_account else "Bronze",
            "points_balance": u.reward_account.points_balance if u.reward_account else 0,
            "order_count": stats.get(u.id, (0, 0))[0],
            "total_spent": stats.get(u.id, (0, 0))[1],
            "created_at": u.created_at,
        }
        for u in users
    ]


@router.get("/customers/{user_id}")
def admin_customer_detail(user_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _find(db, User, user_id, "Customer")
    orders = db.query(Order).options(*ORDER_OPTIONS).filter(Order.user_id == user_id).order_by(desc(Order.created_at)).limit(50).all()
    account = user.reward_account
    ledger = db.query(RewardTransaction).filter(RewardTransaction.account_id == account.id).order_by(desc(RewardTransaction.created_at)).limit(30).all() if account else []
    return {
        "orders": [serialize_order(o) for o in orders],
        "points_ledger": [{"id": t.id, "type": t.tx_type, "points": t.points, "balance_after": t.balance_after, "description": t.description, "created_at": t.created_at} for t in ledger],
    }


@router.put("/customers/{user_id}")
def admin_update_customer(user_id: str, payload: CustomerUpdateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _find(db, User, user_id, "Customer")
    is_super = admin.role.name == "superadmin"
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="You cannot change your own access.")
    if (payload.role is not None or user.role.name != "customer") and not is_super:
        raise HTTPException(status_code=403, detail="Only a super administrator can change staff access.")
    changes = {}
    if payload.role is not None and payload.role != user.role.name:
        changes["role"] = [user.role.name, payload.role]
        user.role = db.query(Role).filter(Role.name == payload.role).one()
    if payload.is_active is not None and payload.is_active != user.is_active:
        changes["is_active"] = payload.is_active
        user.is_active = payload.is_active
    if changes:
        db.query(RefreshToken).filter(RefreshToken.user_id == user.id).update({"revoked": True})
        log_audit(db, "update_customer", "user", user.id, admin.id, admin.email, changes)
    db.commit()
    return {"message": "Account updated."}


@router.post("/customers/{user_id}/loyalty")
def admin_adjust_loyalty(user_id: str, payload: LoyaltyAdjustIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    _find(db, User, user_id, "Customer")
    if payload.points_delta == 0:
        raise HTTPException(status_code=400, detail="Enter the number of points to add or remove.")
    get_or_create_reward_account(db, user_id)
    try:
        tx = apply_reward_transaction(db, user_id, payload.points_delta, "admin_adjust", sanitize_text(payload.description) or "", admin.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    create_notification(db, user_id, "loyalty", "Your points balance changed", payload.description, "/loyalty", email=False)
    log_audit(db, "adjust_loyalty", "user", user_id, admin.id, admin.email, {"delta": payload.points_delta, "reason": payload.description})
    db.commit()
    return {"balance_after": tx.balance_after, "message": "Points adjusted."}


# ---------- Marketing ----------
def _coupon(c: Coupon) -> dict:
    return {
        "id": c.id, "code": c.code, "description": c.description, "discount_type": c.discount_type,
        "discount_value": float(c.discount_value), "min_order_amount": float(c.min_order_amount),
        "max_discount_amount": float(c.max_discount_amount) if c.max_discount_amount is not None else None,
        "used_count": c.used_count, "usage_limit": c.usage_limit, "per_user_limit": c.per_user_limit,
        "starts_at": as_utc(c.starts_at) if c.starts_at else None, "expires_at": as_utc(c.expires_at) if c.expires_at else None,
        "is_active": c.is_active,
    }


@router.get("/coupons")
def admin_list_coupons(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return [_coupon(c) for c in db.query(Coupon).order_by(desc(Coupon.created_at))]


def _save_coupon(db: Session, admin: User, payload: CouponCreateIn, coupon: Coupon | None) -> dict:
    code = payload.code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9_-]+", code):
        raise HTTPException(status_code=400, detail="Use only letters, numbers, dashes and underscores in the code.")
    if db.query(Coupon.id).filter(Coupon.code == code, Coupon.id != (coupon.id if coupon else "")).first():
        raise HTTPException(status_code=409, detail="Coupon code already exists.")
    creating = coupon is None
    coupon = coupon or Coupon()
    for key, value in payload.model_dump().items():
        setattr(coupon, key, Decimal(str(value)) if isinstance(value, float) else value)
    coupon.code = code
    db.add(coupon)
    db.flush()
    log_audit(db, "create_coupon" if creating else "update_coupon", "coupon", coupon.id, admin.id, admin.email, {"code": code})
    db.commit()
    return _coupon(coupon)


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
def admin_create_coupon(payload: CouponCreateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_coupon(db, admin, payload, None)


@router.put("/coupons/{coupon_id}")
def admin_update_coupon(coupon_id: str, payload: CouponCreateIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return _save_coupon(db, admin, payload, _find(db, Coupon, coupon_id, "Coupon"))


@router.get("/newsletter")
def admin_newsletter(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    campaigns = db.query(NewsletterCampaign).order_by(desc(NewsletterCampaign.created_at)).limit(50).all()
    return {
        "email_configured": settings.email_configured,
        "active_subscribers": db.query(NewsletterSubscription).filter(NewsletterSubscription.is_active.is_(True)).count(),
        "campaigns": [
            {"id": c.id, "subject": c.subject, "recipient_count": c.recipient_count, "delivery": c.delivery, "created_at": c.created_at}
            for c in campaigns
        ],
    }


@router.post("/newsletter/campaigns", status_code=201)
def send_campaign(payload: CampaignIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    if not settings.email_configured:
        raise HTTPException(status_code=503, detail="Email is not set up. Add the SMTP settings on the server before sending a campaign.")
    subscribers = db.query(NewsletterSubscription).filter(NewsletterSubscription.is_active.is_(True)).all()
    if not subscribers:
        raise HTTPException(status_code=409, detail="There are no active subscribers yet.")
    paragraphs = "".join(f"<p>{html.escape(line)}</p>" for line in payload.body.splitlines() if line.strip())
    for s in subscribers:
        link = f"{settings.FRONTEND_URL.rstrip('/')}/unsubscribe?token={s.unsubscribe_token}"
        queue_email(db, s.email, payload.subject, f'{paragraphs}<p style="font-size:12px;"><a href="{link}" style="color:#6E6256;">Unsubscribe</a></p>')
    campaign = NewsletterCampaign(subject=payload.subject, body=payload.body, recipient_count=len(subscribers), created_by_id=admin.id)
    db.add(campaign)
    log_audit(db, "send_campaign", "newsletter", None, admin.id, admin.email, {"subject": payload.subject, "recipients": len(subscribers)})
    db.commit()
    return {"message": f"Campaign is being sent to {len(subscribers)} subscriber(s)."}


# ---------- Moderation ----------
@router.get("/moderation/queue")
def moderation_queue(mod: User = Depends(require_moderator), db: Session = Depends(get_db)):
    posts = (
        db.query(CommunityPost).options(joinedload(CommunityPost.user))
        .order_by(desc(CommunityPost.is_flagged), desc(CommunityPost.created_at)).limit(60).all()
    )
    reports = db.query(PostReport).filter(PostReport.status == "open").all()
    reviews = db.query(Review).options(joinedload(Review.user), joinedload(Review.product)).order_by(desc(Review.created_at)).limit(60).all()
    return {
        "posts": [
            {
                "id": p.id, "caption": p.caption, "image_url": p.image_url, "author": p.user.full_name,
                "is_approved": p.is_approved, "is_flagged": p.is_flagged,
                "reports": [{"reason": r.reason, "details": r.details} for r in reports if r.post_id == p.id],
                "created_at": p.created_at,
            }
            for p in posts
        ],
        "comments": [
            {
                "id": c.id, "body": c.body, "author": c.user.full_name, "is_hidden": c.is_hidden, "created_at": c.created_at,
                "post_caption": c.post.caption,
            }
            for c in db.query(CommunityComment).options(joinedload(CommunityComment.user), joinedload(CommunityComment.post))
            .order_by(desc(CommunityComment.created_at)).limit(60)
        ],
        "reviews": [
            {
                "id": r.id, "rating": r.rating, "title": r.title, "body": r.body, "photos": r.photos or [], "author": r.user.full_name,
                "product_name": r.product.name, "is_approved": r.is_approved, "is_verified_purchase": r.is_verified_purchase, "created_at": r.created_at,
            }
            for r in reviews
        ],
    }


@router.put("/moderation/posts/{post_id}")
def moderate_post(post_id: str, approved: bool = Query(...), mod: User = Depends(require_moderator), db: Session = Depends(get_db)):
    post = _find(db, CommunityPost, post_id, "Post")
    post.is_approved = approved
    post.is_flagged = False
    db.query(PostReport).filter(PostReport.post_id == post_id, PostReport.status == "open").update({"status": "dismissed" if approved else "actioned"})
    if not approved:
        create_notification(db, post.user_id, "system", "Your community post was removed", "A moderator removed your post because it did not follow our community guidelines.", "/community-guidelines")
    log_audit(db, "approve_community_post" if approved else "remove_community_post", "community_post", post_id, mod.id, mod.email)
    db.commit()
    return {"message": "Post is visible." if approved else "Post removed from the community."}


@router.put("/moderation/comments/{comment_id}")
def moderate_comment(comment_id: str, approved: bool = Query(...), mod: User = Depends(require_moderator), db: Session = Depends(get_db)):
    comment = _find(db, CommunityComment, comment_id, "Comment")
    if comment.is_hidden == approved:
        comment.is_hidden = not approved
        comment.post.comments_count = max(0, comment.post.comments_count + (1 if approved else -1))
        log_audit(db, "restore_comment" if approved else "hide_comment", "community_comment", comment_id, mod.id, mod.email)
        db.commit()
    return {"message": "Comment is visible." if approved else "Comment hidden."}


@router.put("/moderation/reviews/{review_id}")
def moderate_review(review_id: str, approved: bool = Query(...), mod: User = Depends(require_moderator), db: Session = Depends(get_db)):
    review = _find(db, Review, review_id, "Review")
    review.is_approved = approved
    db.flush()
    recompute_product_rating(db, review.product_id)
    log_audit(db, "moderate_review", "review", review_id, mod.id, mod.email, {"approved": approved})
    db.commit()
    return {"message": "Review is visible." if approved else "Review hidden."}


@router.get("/audit-logs")
def list_audit_logs(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(desc(AuditLog.created_at)).limit(200).all()
    return [
        {
            "id": entry.id, "actor_email": entry.actor_email, "action": entry.action, "entity_type": entry.entity_type,
            "entity_id": entry.entity_id, "details": entry.details, "created_at": entry.created_at,
        }
        for entry in logs
    ]
