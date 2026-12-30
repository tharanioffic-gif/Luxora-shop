from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.api.routes.catalog import serialize_product
from app.core.database import get_db
from app.core.security import utcnow
from app.models.catalog import Collection, Product, ProductVariant
from app.models.engagement import BackInStockAlert
from app.models.user import User
from app.schemas.catalog import NotifyMeIn
from app.services.pricing_service import collection_is_live, has_early_access

router = APIRouter(prefix="/collections", tags=["Collections & Exclusive Drops"])


@router.get("")
def list_collections(exclusive_only: bool = False, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    q = db.query(Collection).filter(Collection.is_active.is_(True), or_(Collection.ends_at.is_(None), Collection.ends_at > utcnow()))
    if exclusive_only:
        q = q.filter((Collection.is_exclusive.is_(True)) | (Collection.is_limited_edition.is_(True)))
    cols = q.order_by(Collection.launch_at.asc().nullslast(), Collection.created_at.desc()).all()
    out = []
    for c in cols:
        is_live = collection_is_live(c)
        count = db.query(Product).filter(Product.collection_id == c.id, Product.is_active.is_(True)).count()
        out.append({
            "id": c.id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "banner_image_url": c.banner_image_url,
            "season": c.season,
            "is_exclusive": c.is_exclusive,
            "is_limited_edition": c.is_limited_edition,
            "is_featured": c.is_featured,
            "early_access_tier": c.early_access_tier,
            "launch_at": c.launch_at,
            "ends_at": c.ends_at,
            "is_live": is_live,
            "has_early_access": has_early_access(c, user),
            "product_count": count,
        })
    return out


@router.get("/{slug}")
def get_collection_detail(slug: str, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    c = db.query(Collection).filter(Collection.slug == slug, Collection.is_active.is_(True)).first()
    if not c:
        raise HTTPException(status_code=404, detail="Collection not found.")
    is_live = collection_is_live(c)

    products = (
        db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.variants).joinedload(ProductVariant.inventory))
        .filter(Product.collection_id == c.id, Product.is_active.is_(True))
        .all()
    )
    return {
        "collection": {
            "id": c.id,
            "name": c.name,
            "slug": c.slug,
            "description": c.description,
            "banner_image_url": c.banner_image_url,
            "season": c.season,
            "is_exclusive": c.is_exclusive,
            "is_limited_edition": c.is_limited_edition,
            "early_access_tier": c.early_access_tier,
            "launch_at": c.launch_at,
            "is_live": is_live,
            "has_early_access": has_early_access(c, user),
        },
        "products": [serialize_product(p) for p in products],
    }


@router.post("/notify-me", status_code=status.HTTP_201_CREATED)
def subscribe_alert(payload: NotifyMeIn, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    if payload.alert_type == "collection_launch":
        target = db.get(Collection, payload.collection_id) if payload.collection_id else None
    else:
        target = db.get(Product, payload.product_id) if payload.product_id else None
    if not target:
        raise HTTPException(status_code=404, detail="We could not find what you want to be notified about.")
    email = payload.email.lower().strip()
    fields = {
        "email": email,
        "product_id": payload.product_id if payload.alert_type == "back_in_stock" else None,
        "collection_id": payload.collection_id if payload.alert_type == "collection_launch" else None,
        "variant_id": payload.variant_id if payload.alert_type == "back_in_stock" else None,
        "alert_type": payload.alert_type,
    }
    if not db.query(BackInStockAlert).filter_by(is_sent=False, **fields).first():
        db.add(BackInStockAlert(user_id=user.id if user and user.email == email else None, **fields))
        db.commit()
    return {"message": "You are on the list. We will email you as soon as it is available."}
