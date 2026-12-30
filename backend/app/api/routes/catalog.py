from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, and_, asc, cast, desc, func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import settings
from app.core.database import get_db
from app.core.security import as_utc, utcnow
from app.models.catalog import Category, Collection, Inventory, Product, ProductVariant
from app.models.commerce import Coupon
from app.services.pricing_service import collection_is_live, unit_price

router = APIRouter(prefix="/catalog", tags=["Catalog"])

DEPARTMENTS = {"women": ["women", "unisex"], "men": ["men", "unisex"], "kids": ["kids"], "unisex": ["unisex"]}


def serialize_product(p: Product, include_size_chart: bool = False, include_inactive_variants: bool = False) -> dict:
    price = float(p.price)
    disc = float(p.discount_price) if p.discount_price is not None else None
    eff = disc if disc is not None else price
    disc_pct = int(round((1 - eff / price) * 100)) if disc is not None and price > 0 else 0

    variants = []
    total_stock = 0
    for v in p.variants:
        if not v.is_active and not include_inactive_variants:
            continue
        avail = v.inventory.available if v.inventory else 0
        total_stock += avail
        variants.append({
            "id": v.id,
            "sku": v.sku,
            "size": v.size,
            "color": v.color,
            "color_hex": v.color_hex,
            "price_override": float(v.price_override) if v.price_override is not None else None,
            "available_stock": avail,
            "low_stock_threshold": v.inventory.low_stock_threshold if v.inventory else 5,
            "is_active": v.is_active,
        })

    data = {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "slug": p.slug,
        "brand": p.brand,
        "gender": p.gender,
        "category_id": p.category_id,
        "category_name": p.category.name if p.category else "",
        "category_slug": p.category.slug if p.category else "",
        "collection_id": p.collection_id,
        "collection_name": p.collection.name if p.collection else None,
        "size_chart_id": p.size_chart_id,
        "gst_rate": float(p.gst_rate) if p.gst_rate is not None else None,
        "launch_at": as_utc(p.collection.launch_at) if p.collection and not collection_is_live(p.collection) else None,
        "early_access_tier": p.collection.early_access_tier if p.collection and not collection_is_live(p.collection) else None,
        "price": price,
        "discount_price": disc,
        "effective_price": eff,
        "discount_percent": disc_pct,
        "description": p.description,
        "fabric_details": p.fabric_details,
        "care_instructions": p.care_instructions,
        "video_url": p.video_url,
        "occasions": p.occasions or [],
        "style_tags": p.style_tags or [],
        "outfit_slot": p.outfit_slot,
        "is_featured": p.is_featured,
        "is_new_arrival": p.is_new_arrival,
        "is_best_seller": p.is_best_seller,
        "is_trending": p.is_trending,
        "is_limited_edition": p.is_limited_edition,
        "is_active": p.is_active,
        "rating_avg": round(float(p.rating_avg or 0), 2),
        "review_count": int(p.review_count or 0),
        "sold_count": int(p.sold_count or 0),
        "total_stock": total_stock,
        "images": [
            {
                "id": img.id,
                "url": img.url,
                "alt_text": img.alt_text,
                "color": img.color,
                "is_primary": img.is_primary,
                "sort_order": img.sort_order,
            }
            for img in sorted(p.images, key=lambda i: i.sort_order)
        ],
        "variants": variants,
        "created_at": p.created_at,
    }
    if include_size_chart and p.size_chart:
        data["size_chart"] = p.size_chart.measurements
        data["size_chart_notes"] = p.size_chart.fit_notes
    return data


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    cats = db.query(Category).filter(Category.is_active.is_(True)).order_by(Category.sort_order, Category.name).all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "image_url": c.image_url,
            "sort_order": c.sort_order,
        }
        for c in cats
    ]


@router.get("/products")
def list_products(
    q: Optional[str] = None,
    category: Optional[str] = None,
    gender: Optional[str] = None,
    collection: Optional[str] = None,
    occasion: Optional[str] = None,
    brand: Optional[str] = None,
    size: Optional[str] = None,
    color: Optional[str] = None,
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    in_stock: Optional[bool] = None,
    featured: Optional[bool] = None,
    new_arrival: Optional[bool] = None,
    best_seller: Optional[bool] = None,
    trending: Optional[bool] = None,
    on_sale: Optional[bool] = None,
    slot: Optional[str] = None,
    sort: str = "newest",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=120),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            selectinload(Product.images),
            selectinload(Product.variants).joinedload(ProductVariant.inventory),
        )
        .filter(Product.is_active.is_(True))
    )
    selling_price = func.coalesce(Product.discount_price, Product.price)

    # Every word must match somewhere, so "black dress" finds black dresses rather than nothing.
    for word in (q or "").split()[:6]:
        stem = word[:-1] if len(word) > 4 and word.lower().endswith("s") else word
        term = "%" + stem.replace("\\", "").replace("%", "").replace("_", "") + "%"
        query = query.filter(or_(
            Product.name.ilike(term), Product.description.ilike(term), Product.brand.ilike(term), Product.sku.ilike(term),
            Product.category.has(Category.name.ilike(term)), Product.variants.any(ProductVariant.color.ilike(term)),
        ))
    if category:
        cat_obj = db.query(Category).filter(Category.slug == category.lower()).first()
        if cat_obj:
            query = query.filter(Product.category_id == cat_obj.id)
        elif category.lower() in ("women", "men", "kids"):
            query = query.filter(Product.gender.in_(DEPARTMENTS[category.lower()]))
        elif category.lower() == "new-arrivals":
            query = query.filter(Product.is_new_arrival.is_(True))
        elif category.lower() == "sale":
            query = query.filter(Product.discount_price.isnot(None))
        else:
            return {"items": [], "total": 0, "page": page, "page_size": page_size, "pages": 0}
    if gender and gender.lower() in DEPARTMENTS:
        query = query.filter(Product.gender.in_(DEPARTMENTS[gender.lower()]))
    if collection:
        col = db.query(Collection).filter(Collection.slug == collection.lower()).first()
        if col:
            query = query.filter(Product.collection_id == col.id)
        else:
            return {"items": [], "total": 0, "page": page, "page_size": page_size, "pages": 0}
    if brand:
        query = query.filter(func.lower(Product.brand) == brand.lower())
    if min_price is not None:
        query = query.filter(selling_price >= min_price)
    if max_price is not None:
        query = query.filter(selling_price <= max_price)
    if featured is True:
        query = query.filter(Product.is_featured.is_(True))
    if new_arrival is True:
        query = query.filter(Product.is_new_arrival.is_(True))
    if best_seller is True:
        query = query.filter(Product.is_best_seller.is_(True))
    if trending is True:
        query = query.filter(Product.is_trending.is_(True))
    if on_sale is True:
        query = query.filter(Product.discount_price.isnot(None))
    if slot:
        query = query.filter(Product.outfit_slot == slot.lower())

    sort_map = {
        "price_asc": asc(selling_price),
        "price_desc": desc(selling_price),
        "popular": desc(Product.sold_count),
        "rating": desc(Product.rating_avg),
        "newest": desc(Product.created_at),
    }
    if occasion and occasion.isalpha():
        query = query.filter(cast(Product.occasions, String).like(f'%"{occasion.lower()}"%'))
    if size or color or in_stock:
        # One variant must satisfy all three, otherwise "M, black, in stock" matches a black S and a white M.
        wanted = [ProductVariant.is_active.is_(True)]
        if size:
            wanted.append(func.upper(ProductVariant.size) == size.upper())
        if color:
            wanted.append(func.lower(ProductVariant.color) == color.lower())
        if in_stock:
            wanted.append(ProductVariant.inventory.has(Inventory.quantity > Inventory.reserved_quantity))
        query = query.filter(Product.variants.any(and_(*wanted)))

    total = query.order_by(None).count()
    products = (
        query.order_by(sort_map.get(sort, desc(Product.created_at)), Product.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [serialize_product(p) for p in products],
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": (total + page_size - 1) // page_size,
    }


SIZE_ORDER = {s: i for i, s in enumerate(["XXS", "XS", "S", "M", "L", "XL", "XXL"])}


@router.get("/facets")
def catalog_facets(db: Session = Depends(get_db)):
    products = (
        db.query(Product)
        .options(selectinload(Product.variants), joinedload(Product.collection))
        .filter(Product.is_active.is_(True))
        .all()
    )
    variants = [v for p in products for v in p.variants if v.is_active]
    prices = [float(unit_price(p)) for p in products] or [0]
    collections = {p.collection.slug: p.collection.name for p in products if p.collection and p.collection.is_active}
    return {
        "brands": sorted({p.brand for p in products}),
        "sizes": sorted({v.size for v in variants}, key=lambda s: (SIZE_ORDER.get(s, 50), len(s), s)),
        "colors": [{"name": k, "hex": h} for k, h in sorted({v.color: v.color_hex for v in variants}.items())],
        "occasions": sorted({o for p in products for o in (p.occasions or [])}),
        "collections": [{"slug": k, "name": n} for k, n in sorted(collections.items(), key=lambda c: c[1])],
        "min_price": min(prices),
        "max_price": max(prices),
    }


@router.get("/offers")
def current_offers(db: Session = Depends(get_db)):
    """What the promotional banners may truthfully claim right now."""
    on_sale = db.query(Product).filter(Product.is_active.is_(True), Product.discount_price.isnot(None)).all()
    best = max((int(round((1 - float(p.discount_price) / float(p.price)) * 100)) for p in on_sale), default=0)
    now = utcnow()
    coupon = (
        db.query(Coupon)
        .filter(
            Coupon.is_active.is_(True),
            Coupon.discount_type == "percent",
            or_(Coupon.starts_at.is_(None), Coupon.starts_at <= now),
            or_(Coupon.expires_at.is_(None), Coupon.expires_at > now),
            or_(Coupon.usage_limit.is_(None), Coupon.used_count < Coupon.usage_limit),
        )
        .order_by(desc(Coupon.discount_value))
        .first()
    )
    return {
        "max_discount_percent": best,
        "sale_count": len(on_sale),
        "coupon": {"code": coupon.code, "percent": float(coupon.discount_value), "min_order": float(coupon.min_order_amount)} if coupon else None,
        "free_shipping_threshold": float(settings.FREE_SHIPPING_THRESHOLD),
    }


@router.get("/products/{slug_or_id}")
def get_product_detail(slug_or_id: str, db: Session = Depends(get_db)):
    p = (
        db.query(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.collection),
            joinedload(Product.size_chart),
            joinedload(Product.images),
            joinedload(Product.variants).joinedload(ProductVariant.inventory),
        )
        .filter(or_(Product.slug == slug_or_id, Product.id == slug_or_id), Product.is_active.is_(True))
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Product not found.")

    related = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.variants).joinedload(ProductVariant.inventory))
        .filter(Product.is_active.is_(True), Product.category_id == p.category_id, Product.id != p.id)
        .limit(4)
        .all()
    )

    complementary_slots = {
        "top": ["bottom", "jacket", "accessory"],
        "bottom": ["top", "jacket", "accessory"],
        "dress": ["jacket", "accessory"],
        "jacket": ["top", "bottom", "accessory"],
        "accessory": ["dress", "top", "bottom"],
    }.get(p.outfit_slot, ["accessory", "top", "bottom"])

    department = ["kids"] if p.gender == "kids" else ([p.gender, "unisex"] if p.gender != "unisex" else ["women", "men", "unisex"])
    candidates = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.collection), selectinload(Product.images), selectinload(Product.variants).joinedload(ProductVariant.inventory))
        .filter(Product.is_active.is_(True), Product.id != p.id, Product.outfit_slot.in_(complementary_slots), Product.gender.in_(department))
        .all()
    )
    shared = {t.lower() for t in [*(p.occasions or []), *(p.style_tags or [])]}
    candidates = [c for c in candidates if collection_is_live(c.collection)]
    candidates.sort(key=lambda c: len(shared & {t.lower() for t in [*(c.occasions or []), *(c.style_tags or [])]}), reverse=True)
    look_items = [next((c for c in candidates if c.outfit_slot == slot), None) for slot in complementary_slots]
    look_items = [c for c in look_items if c]

    return {
        "product": serialize_product(p, include_size_chart=True),
        "related_products": [serialize_product(r) for r in related],
        "complete_the_look": [serialize_product(r) for r in look_items],
    }
