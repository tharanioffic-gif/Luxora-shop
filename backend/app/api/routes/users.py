from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import check_auth_rate_limit, generate_secure_token, hash_password, sanitize_text, verify_password
from app.models.commerce import Cart, CartItem, Order, Wishlist, WishlistItem
from app.models.community import CommunityComment, CommunityPost, NewsletterSubscription
from app.models.engagement import AIRecommendation, BackInStockAlert, FashionQuizResult, SavedOutfit, TryOnJob
from app.models.user import Address, CustomerProfile, RefreshToken, User
from app.schemas.auth import AddressIn, DeleteAccountRequest, ProfileUpdate
from app.services.cloudinary_service import delete_media

router = APIRouter(prefix="/users", tags=["Customer Profile & Addresses"])


@router.get("/profile")
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).first()
    if not prof:
        prof = CustomerProfile(user_id=user.id)
        db.add(prof)
        db.commit()
        db.refresh(prof)
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "is_verified": user.is_verified,
        "referral_code": user.referral_code,
        "profile": {
            "avatar_url": prof.avatar_url,
            "date_of_birth": prof.date_of_birth,
            "gender_preference": prof.gender_preference,
            "preferred_style": prof.preferred_style,
            "preferred_fit": prof.preferred_fit,
            "preferred_colors": prof.preferred_colors or [],
            "preferred_occasions": prof.preferred_occasions or [],
            "height_cm": prof.height_cm,
            "weight_kg": prof.weight_kg,
            "chest_cm": prof.chest_cm,
            "waist_cm": prof.waist_cm,
            "hip_cm": prof.hip_cm,
            "bio": prof.bio,
        },
    }


@router.put("/profile")
def update_profile(payload: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).first()
    if not prof:
        prof = CustomerProfile(user_id=user.id)
        db.add(prof)
    if payload.full_name is not None:
        user.full_name = sanitize_text(payload.full_name) or user.full_name
    if payload.phone is not None:
        user.phone = sanitize_text(payload.phone)
    if payload.date_of_birth is not None and payload.date_of_birth != prof.date_of_birth:
        if prof.date_of_birth is not None:
            raise HTTPException(status_code=400, detail="Your date of birth is already set. Contact us if it needs correcting.")
        if not date(1900, 1, 1) < payload.date_of_birth < date.today():
            raise HTTPException(status_code=400, detail="Enter a valid date of birth.")
        prof.date_of_birth = payload.date_of_birth
    for field in [
        "gender_preference", "preferred_style", "preferred_fit",
        "preferred_colors", "preferred_occasions", "height_cm", "weight_kg",
        "chest_cm", "waist_cm", "hip_cm", "bio",
    ]:
        val = getattr(payload, field)
        if val is not None:
            setattr(prof, field, sanitize_text(val) if isinstance(val, str) else val)
    db.commit()
    return {"message": "Profile updated successfully."}


@router.get("/addresses")
def list_addresses(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    addrs = (
        db.query(Address)
        .filter(Address.user_id == user.id)
        .order_by(Address.is_default.desc(), Address.created_at.desc())
        .all()
    )
    return [
        {
            "id": a.id,
            "label": a.label,
            "recipient_name": a.recipient_name,
            "phone": a.phone,
            "line1": a.line1,
            "line2": a.line2,
            "city": a.city,
            "state": a.state,
            "postal_code": a.postal_code,
            "country": a.country,
            "is_default": a.is_default,
            "created_at": a.created_at,
        }
        for a in addrs
    ]


@router.post("/addresses", status_code=status.HTTP_201_CREATED)
def add_address(payload: AddressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    existing_count = db.query(Address).filter(Address.user_id == user.id).count()
    is_default = payload.is_default or existing_count == 0
    if is_default:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    addr = Address(
        user_id=user.id,
        label=sanitize_text(payload.label) or "Home",
        recipient_name=sanitize_text(payload.recipient_name) or payload.recipient_name,
        phone=sanitize_text(payload.phone) or payload.phone,
        line1=sanitize_text(payload.line1) or payload.line1,
        line2=sanitize_text(payload.line2) or "",
        city=sanitize_text(payload.city) or payload.city,
        state=sanitize_text(payload.state) or payload.state,
        postal_code=sanitize_text(payload.postal_code) or payload.postal_code,
        country=sanitize_text(payload.country) or "India",
        is_default=is_default,
    )
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return {"id": addr.id, "message": "Address saved.", "is_default": addr.is_default}


@router.put("/addresses/{address_id}")
def update_address(address_id: str, payload: AddressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")
    if payload.is_default:
        db.query(Address).filter(Address.user_id == user.id).update({"is_default": False})
    for k, v in payload.model_dump().items():
        setattr(addr, k, sanitize_text(v) if isinstance(v, str) else v)
    db.commit()
    return {"message": "Address updated."}


@router.delete("/addresses/{address_id}")
def delete_address(address_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found.")
    was_default = addr.is_default
    db.delete(addr)
    db.flush()
    if was_default:
        replacement = db.query(Address).filter(Address.user_id == user.id).order_by(Address.created_at.desc()).first()
        if replacement:
            replacement.is_default = True
    db.commit()
    return {"message": "Address deleted."}


@router.post("/delete-account")
def delete_account(payload: DeleteAccountRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Erase personal data. Orders are kept, without contact details, because tax law requires the records."""
    check_auth_rate_limit(request)
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=400, detail="That password is not correct.")
    if user.role and user.role.name != "customer":
        raise HTTPException(status_code=400, detail="Staff accounts are removed by an administrator.")
    active = db.query(Order).filter(Order.user_id == user.id, Order.status.notin_(["delivered", "cancelled", "refunded"])).count()
    if active:
        raise HTTPException(status_code=409, detail="You have an order in progress. You can delete your account once it is complete.")

    for job in db.query(TryOnJob).filter(TryOnJob.user_id == user.id).all():
        delete_media(job.source_photo_key or "")
    for model in (TryOnJob, SavedOutfit, FashionQuizResult, AIRecommendation, BackInStockAlert, CommunityComment, CommunityPost, Address, RefreshToken):
        db.query(model).filter(model.user_id == user.id).delete(synchronize_session=False)
    for parent, child, key in ((Cart, CartItem, CartItem.cart_id), (Wishlist, WishlistItem, WishlistItem.wishlist_id)):
        ids = [row.id for row in db.query(parent.id).filter(parent.user_id == user.id)]
        db.query(child).filter(key.in_(ids)).delete(synchronize_session=False)
    db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).delete(synchronize_session=False)
    db.query(NewsletterSubscription).filter(NewsletterSubscription.email == user.email).delete(synchronize_session=False)
    for order in db.query(Order).filter(Order.user_id == user.id).all():
        kept = {k: (order.shipping_address or {}).get(k, "") for k in ("city", "state", "postal_code", "country")}
        order.shipping_address = {"label": "", "recipient_name": "Deleted customer", "phone": "", "line1": "", "line2": "", **kept}
    user.email = f"deleted-{user.id}@deleted.invalid"
    user.full_name = "Deleted customer"
    user.phone = None
    user.password_hash = hash_password(generate_secure_token())
    user.is_active = False
    db.commit()
    return {"message": "Your account and personal data have been deleted."}
