from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.catalog import Product, ProductVariant
from app.models.commerce import Cart, CartItem, Wishlist, WishlistItem
from app.models.user import User
from app.schemas.commerce import ApplyCouponIn, CartBulkAdd, CartItemAdd, CartItemUpdate, WishlistAddIn
from app.services.pricing_service import build_quote, collection_is_live, ensure_purchasable, evaluate_coupon, serialize_quote, unit_price

router = APIRouter(tags=["Cart & Wishlist"])


def get_or_create_cart(db: Session, user_id: str) -> Cart:
    cart = db.query(Cart).filter(Cart.user_id == user_id).first()
    if not cart:
        cart = Cart(user_id=user_id)
        db.add(cart)
        db.flush()
    return cart


def load_cart_items(db: Session, cart: Cart) -> list[CartItem]:
    return (
        db.query(CartItem)
        .join(Product, Product.id == CartItem.product_id)
        .join(ProductVariant, ProductVariant.id == CartItem.variant_id)
        .options(
            joinedload(CartItem.product).selectinload(Product.images),
            joinedload(CartItem.product).joinedload(Product.collection),
            joinedload(CartItem.variant).joinedload(ProductVariant.inventory),
        )
        # A piece withdrawn from sale drops out of the bag instead of blocking checkout.
        .filter(CartItem.cart_id == cart.id, Product.is_active.is_(True), ProductVariant.is_active.is_(True))
        .order_by(CartItem.created_at, CartItem.id)
        .all()
    )


def cart_response(db: Session, cart: Cart, user: User) -> dict:
    return serialize_quote(build_quote(db, user, load_cart_items(db, cart), cart.coupon_code))


@router.get("/cart")
def get_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    db.commit()
    return cart_response(db, cart, user)


def _add(db: Session, user: User, cart: Cart, payload: CartItemAdd) -> None:
    variant = (
        db.query(ProductVariant)
        .options(joinedload(ProductVariant.inventory), joinedload(ProductVariant.product).joinedload(Product.collection))
        .filter(ProductVariant.id == payload.variant_id, ProductVariant.product_id == payload.product_id, ProductVariant.is_active.is_(True))
        .first()
    )
    if not variant:
        raise HTTPException(status_code=404, detail="Selected product variant not found.")
    ensure_purchasable(variant.product, user)
    available = variant.inventory.available if variant.inventory else 0
    existing = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.variant_id == variant.id).first()
    desired = (existing.quantity if existing else 0) + payload.quantity
    if desired > available:
        raise HTTPException(status_code=409, detail=f"Only {available} of {variant.product.name} left in this size and colour.")
    if existing:
        existing.quantity = desired
    else:
        db.add(CartItem(cart_id=cart.id, product_id=payload.product_id, variant_id=variant.id, quantity=payload.quantity))
    db.flush()


@router.post("/cart/items")
def add_cart_item(payload: CartItemAdd, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    _add(db, user, cart, payload)
    db.commit()
    return cart_response(db, cart, user)


@router.post("/cart/items/bulk")
def add_outfit_to_cart(payload: CartBulkAdd, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Adds a whole outfit or none of it."""
    cart = get_or_create_cart(db, user.id)
    for item in payload.items:
        _add(db, user, cart, item)
    db.commit()
    return cart_response(db, cart, user)


@router.put("/cart/items/{item_id}")
def update_cart_item(item_id: str, payload: CartItemUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    item = (
        db.query(CartItem)
        .options(joinedload(CartItem.variant).joinedload(ProductVariant.inventory))
        .filter(CartItem.id == item_id, CartItem.cart_id == cart.id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found.")
    avail = item.variant.inventory.available if item.variant and item.variant.inventory else 0
    if payload.quantity > avail:
        raise HTTPException(status_code=409, detail=f"Only {avail} piece(s) in stock.")
    item.quantity = payload.quantity
    db.commit()
    return cart_response(db, cart, user)


@router.delete("/cart/items/{item_id}")
def remove_cart_item(item_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    item = db.query(CartItem).filter(CartItem.id == item_id, CartItem.cart_id == cart.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found.")
    db.delete(item)
    db.commit()
    return cart_response(db, cart, user)


@router.post("/cart/coupon")
def apply_coupon(payload: ApplyCouponIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    subtotal = build_quote(db, user, load_cart_items(db, cart)).subtotal
    coupon_obj, _, _, msg = evaluate_coupon(db, payload.code, user.id, subtotal)
    if not coupon_obj:
        raise HTTPException(status_code=400, detail=msg)
    cart.coupon_code = coupon_obj.code
    db.commit()
    return cart_response(db, cart, user)


@router.delete("/cart/coupon")
def remove_coupon(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cart = get_or_create_cart(db, user.id)
    cart.coupon_code = None
    db.commit()
    return cart_response(db, cart, user)


# Wishlist Endpoints
def _get_or_create_wishlist(db: Session, user_id: str) -> Wishlist:
    wl = db.query(Wishlist).filter(Wishlist.user_id == user_id).first()
    if not wl:
        wl = Wishlist(user_id=user_id)
        db.add(wl)
        db.flush()
    return wl


@router.get("/wishlist")
def get_wishlist(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wl = _get_or_create_wishlist(db, user.id)
    db.commit()
    items = (
        db.query(WishlistItem)
        .options(
            joinedload(WishlistItem.product).selectinload(Product.images),
            joinedload(WishlistItem.product).joinedload(Product.collection),
            joinedload(WishlistItem.product).selectinload(Product.variants).joinedload(ProductVariant.inventory),
        )
        .filter(WishlistItem.wishlist_id == wl.id)
        .order_by(WishlistItem.created_at.desc())
        .all()
    )
    out = []
    for wi in items:
        p = wi.product
        if not p or not p.is_active:
            continue
        eff = float(unit_price(p))
        default_variant = next((v for v in p.variants if v.is_active and (v.inventory.available if v.inventory else 0) > 0), p.variants[0] if p.variants else None)
        out.append({
            "id": wi.id,
            "product_id": p.id,
            "slug": p.slug,
            "name": p.name,
            "brand": p.brand,
            "price": float(p.price),
            "effective_price": eff,
            "saved_price": float(wi.saved_price) if wi.saved_price is not None else eff,
            "price_dropped": wi.saved_price is not None and eff < float(wi.saved_price),
            "image_url": p.images[0].url if p.images else None,
            "default_variant_id": default_variant.id if default_variant else None,
            "variants": [
                {"id": v.id, "size": v.size, "color": v.color, "available_stock": v.inventory.available if v.inventory else 0}
                for v in p.variants if v.is_active
            ],
            "in_stock": any((v.inventory.available if v.inventory else 0) > 0 for v in p.variants if v.is_active),
            "is_live": collection_is_live(p.collection),
            "notify_on_restock": wi.notify_on_restock,
        })
    return {"items": out}


@router.post("/wishlist")
def add_to_wishlist(payload: WishlistAddIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.id == payload.product_id, Product.is_active.is_(True)).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found.")
    wl = _get_or_create_wishlist(db, user.id)
    existing = db.query(WishlistItem).filter(WishlistItem.wishlist_id == wl.id, WishlistItem.product_id == p.id).first()
    if not existing:
        db.add(WishlistItem(
            wishlist_id=wl.id,
            product_id=p.id,
            variant_id=payload.variant_id,
            saved_price=p.discount_price or p.price,
            notify_on_restock=payload.notify_on_restock,
        ))
        db.commit()
    return {"message": "Added to wishlist."}


@router.put("/wishlist/{product_id}/restock-alert")
def set_restock_alert(product_id: str, enabled: bool, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wl = _get_or_create_wishlist(db, user.id)
    item = db.query(WishlistItem).filter(WishlistItem.wishlist_id == wl.id, WishlistItem.product_id == product_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="That piece is not in your wishlist.")
    item.notify_on_restock = enabled
    db.commit()
    return {"notify_on_restock": enabled}


@router.delete("/wishlist/{product_id}")
def remove_from_wishlist(product_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wl = _get_or_create_wishlist(db, user.id)
    item = db.query(WishlistItem).filter(WishlistItem.wishlist_id == wl.id, WishlistItem.product_id == product_id).first()
    if item:
        db.delete(item)
        db.commit()
    return {"message": "Removed from wishlist."}
