import secrets
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_current_user, get_optional_user
from app.api.routes.catalog import serialize_product
from app.core.config import settings
from app.core.database import get_db
from app.core.security import client_ip, rate_limiter, sanitize_text, validate_upload_file
from app.models.catalog import Product, ProductVariant
from app.models.engagement import AIRecommendation, FashionQuizResult, SavedOutfit, TryOnJob
from app.models.user import CustomerProfile, User
from app.schemas.ai import QuizSubmitIn, SaveOutfitIn, SizeRecommendIn, StylistChatIn
from app.services.ai_stylist import compose_outfit, generate_styling_advice, purchasable_products, score_product
from app.services.cloudinary_service import delete_media, private_media, upload_media
from app.services.pricing_service import unit_price
from app.services.sizing_service import DEFAULT_CHART, recommend_size
from app.services.tryon_service import SETUP_MESSAGE, poll_virtual_tryon, run_virtual_tryon

router = APIRouter(prefix="/ai", tags=["AI Stylist, Try-On, Sizing & Quiz"])


@router.post("/stylist/chat")
async def stylist_chat(
    payload: StylistChatIn,
    request: Request,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    # Each message can cost an LLM call, so this is tighter than the global limit.
    rate_limiter.check(f"stylist:{user.id if user else client_ip(request)}", 15, 60)
    user_style = None
    user_gender = None
    if user and user.profile:
        user_style = user.profile.preferred_style
        user_gender = user.profile.gender_preference

    result = await generate_styling_advice(
        db=db,
        prompt=payload.prompt,
        user_style=user_style,
        user_gender=user_gender,
        explicit_occasion=payload.occasion,
        preferred_colors=user.profile.preferred_colors if user and user.profile else None,
        history=payload.history,
    )

    rec_log = AIRecommendation(
        user_id=user.id if user else None,
        prompt=sanitize_text(payload.prompt) or payload.prompt,
        response_text=result["reply"],
        recommended_product_ids=[p["id"] for p in result["recommended_products"]],
        provider=result["provider"],
        occasion=result["occasion"],
    )
    db.add(rec_log)
    db.commit()
    return {**result, "ai_configured": settings.ai_configured}


@router.get("/stylist/history")
def stylist_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AIRecommendation)
        .filter(AIRecommendation.user_id == user.id)
        .order_by(AIRecommendation.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": r.id,
            "prompt": r.prompt,
            "response_text": r.response_text,
            "provider": r.provider,
            "occasion": r.occasion,
            "recommended_product_ids": r.recommended_product_ids or [],
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/recommendations/feed")
def personalized_feed(user: Optional[User] = Depends(get_optional_user), db: Session = Depends(get_db)):
    profile = user.profile if user else None
    style = profile.preferred_style if profile else None
    occasions = (profile.preferred_occasions or []) if profile else []
    colors = {c.lower() for c in (profile.preferred_colors or [])} if profile else set()
    gender = profile.gender_preference if profile else None

    def score(p: Product) -> float:
        s = score_product(p, styles={style.lower()} if style else set(), colors=colors)
        s += 2 * sum(1 for o in occasions if o in (p.occasions or []))
        return s + (4 if gender and p.gender in (gender, "unisex") else 0)

    ranked = sorted(purchasable_products(db), key=score, reverse=True)
    return {"personalized": bool(style or occasions), "style_profile": style, "items": [serialize_product(p) for p in ranked[:8]]}


@router.get("/outfits/trending")
def trending_outfits(db: Session = Depends(get_db)):
    """Complete looks per occasion, built from what is in stock and selling now."""
    pool = purchasable_products(db)
    looks, used = [], set()
    for title, occasion, gender in (
        ("The Desk to Dinner", "office", "women"),
        ("The Evening Edit", "party", "women"),
        ("The Weekend Uniform", "casual", "men"),
    ):
        ranked = sorted(
            (p for p in pool if p.gender in (gender, "unisex") and occasion in (p.occasions or [])),
            key=lambda p: score_product(p) + (p.sold_count or 0) / 50 - (4 if p.id in used else 0),
            reverse=True,
        )
        outfit = compose_outfit(ranked, None)
        if len(outfit) >= 2:
            used |= {p.id for p in outfit}
            looks.append({
                "title": title,
                "occasion": occasion,
                "total": sum(float(unit_price(p)) for p in outfit),
                "products": [serialize_product(p) for p in outfit],
            })
    return looks


@router.post("/size-recommend")
def size_recommendation(payload: SizeRecommendIn, db: Session = Depends(get_db)):
    chart_rows = None
    cat_type = payload.category_type
    if payload.product_id:
        p = (
            db.query(Product)
            .options(joinedload(Product.size_chart), selectinload(Product.variants))
            .filter(Product.id == payload.product_id)
            .first()
        )
        if not p:
            raise HTTPException(status_code=404, detail="Product not found.")
        if not p.size_chart:
            raise HTTPException(status_code=409, detail="This piece comes in one size, so no size advice is needed.")
        cat_type = p.size_chart.category_type
        # Recommend only sizes this product is actually made in.
        made_in = {v.size for v in p.variants if v.is_active}
        chart_rows = [row for row in p.size_chart.measurements if row["size"] in made_in] or p.size_chart.measurements
    return recommend_size(
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        preferred_fit=payload.preferred_fit,
        chest_cm=payload.chest_cm,
        waist_cm=payload.waist_cm,
        hip_cm=payload.hip_cm,
        size_chart_rows=chart_rows or DEFAULT_CHART,
        category_type=cat_type,
    )


@router.get("/try-on/status")
def tryon_provider_status():
    return {"configured": settings.tryon_configured, "message": None if settings.tryon_configured else SETUP_MESSAGE}


def serialize_job(job: TryOnJob, product: Optional[Product]) -> dict:
    return {
        "id": job.id,
        "product_id": job.product_id,
        "product_name": product.name if product else "Removed item",
        "product_slug": product.slug if product else None,
        "photo_path": f"/ai/try-on/jobs/{job.id}/photo",
        "result_image_url": job.result_image_url,
        "status": job.status,
        "error_message": job.error_message,
        "is_saved": job.is_saved,
        "created_at": job.created_at,
    }


@router.post("/try-on", status_code=status.HTTP_201_CREATED)
async def create_tryon_job(
    product_id: str = Form(...),
    photo: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not settings.tryon_configured:
        # Do not collect a personal photo we cannot use.
        raise HTTPException(status_code=503, detail=SETUP_MESSAGE)
    rate_limiter.check(f"tryon:{user.id}", 5, 60)
    product = (
        db.query(Product).options(selectinload(Product.images)).filter(Product.id == product_id, Product.is_active.is_(True)).first()
    )
    if not product or not product.images:
        raise HTTPException(status_code=404, detail="Selected product not found.")
    if product.outfit_slot == "accessory":
        raise HTTPException(status_code=400, detail="Try-on works with clothing. Please choose a garment.")

    content, ext, _ = await validate_upload_file(photo)
    _, storage_key = upload_media(content, ext, folder=f"tryon/{user.id}", private=True)
    garment_url = product.images[0].url
    if garment_url.startswith("/uploads/"):
        garment_url = f"{settings.PUBLIC_API_URL.rstrip('/')}{garment_url}"
    elif garment_url.startswith("/"):
        garment_url = f"{settings.FRONTEND_URL.rstrip('/')}{garment_url}"
    category = {"top": "tops", "jacket": "tops", "bottom": "bottoms", "dress": "one-pieces"}[product.outfit_slot]
    result = await run_virtual_tryon(content, garment_url, category)

    job = TryOnJob(
        user_id=user.id,
        product_id=product.id,
        source_photo_url="",
        source_photo_key=storage_key,
        result_image_url=result["result_image_url"],
        status=result["status"],
        provider=result["provider"],
        provider_job_id=result["provider_job_id"],
        error_message=result["error_message"],
    )
    db.add(job)
    db.commit()
    return serialize_job(job, product)


def _own_job(db: Session, job_id: str, user: User) -> TryOnJob:
    job = db.query(TryOnJob).filter(TryOnJob.id == job_id, TryOnJob.user_id == user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Try-on entry not found.")
    return job


@router.get("/try-on/jobs")
def list_tryon_jobs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    jobs = db.query(TryOnJob).filter(TryOnJob.user_id == user.id).order_by(TryOnJob.created_at.desc()).limit(50).all()
    products = {p.id: p for p in db.query(Product).filter(Product.id.in_([j.product_id for j in jobs if j.product_id]))}
    return [serialize_job(j, products.get(j.product_id)) for j in jobs]


@router.get("/try-on/jobs/{job_id}")
async def get_tryon_job(job_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    job = _own_job(db, job_id, user)
    if job.status == "processing" and job.provider_job_id:
        result = await poll_virtual_tryon(job.provider_job_id)
        if result["status"] != job.status:
            job.status = result["status"]
            job.result_image_url = result["result_image_url"]
            job.error_message = result["error_message"]
            db.commit()
    return serialize_job(job, db.get(Product, job.product_id) if job.product_id else None)


@router.get("/try-on/jobs/{job_id}/photo")
def get_tryon_photo(job_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    media = private_media(_own_job(db, job_id, user).source_photo_key or "")
    if not media:
        raise HTTPException(status_code=404, detail="Photo not found.")
    headers = {"Cache-Control": "private, no-store"}
    return RedirectResponse(media, headers=headers) if isinstance(media, str) else FileResponse(media, headers=headers)


@router.post("/try-on/jobs/{job_id}/save")
def save_tryon_job(job_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    job = _own_job(db, job_id, user)
    if job.status != "completed":
        raise HTTPException(status_code=409, detail="Only finished looks can be saved.")
    job.is_saved = True
    db.commit()
    return {"message": "Look saved to your profile."}


@router.delete("/try-on/jobs/{job_id}")
def delete_tryon_job(job_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    job = _own_job(db, job_id, user)
    if job.source_photo_key:
        delete_media(job.source_photo_key, resource_type="image")
    db.delete(job)
    db.commit()
    return {"message": "Uploaded photo and try-on record permanently deleted."}


# Fashion Style Quiz
@router.post("/quiz")
def submit_quiz(payload: QuizSubmitIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    products = purchasable_products(db)
    budget_map = {
        "under-2500": (0, 2500),
        "2500-6000": (2000, 6500),
        "6000-15000": (5500, 16000),
        "luxury-unlimited": (0, 999999),
    }
    lo, hi = budget_map.get(payload.budget_range, (0, 999999))
    scored = []
    for p in products:
        price = float(unit_price(p))
        s = 0.0
        tags = [t.lower() for t in (p.style_tags or [])]
        if payload.preferred_style.lower() in tags:
            s += 5.0
        if payload.aesthetic.lower() in tags:
            s += 4.0
        if any(o.lower() in [po.lower() for po in (p.occasions or [])] for o in payload.occasions):
            s += 3.5
        if lo <= price <= hi:
            s += 3.0
        if any(c.lower() in v.color.lower() for c in payload.preferred_colors for v in p.variants):
            s += 2.5
        scored.append((s, p))
    scored.sort(key=lambda x: x[0], reverse=True)
    top_products = [p for _, p in scored[:6]]

    summary = (
        f"You lean {payload.preferred_style.lower()} with a {payload.aesthetic.lower()} edge, "
        f"in a {payload.preferred_fit} fit"
        + (f" and shades of {', '.join(c.lower() for c in payload.preferred_colors[:3])}." if payload.preferred_colors else ".")
    )

    quiz = FashionQuizResult(
        user_id=user.id,
        preferred_style=payload.preferred_style,
        aesthetic=payload.aesthetic,
        preferred_colors=payload.preferred_colors,
        occasions=payload.occasions,
        budget_range=payload.budget_range,
        preferred_fit=payload.preferred_fit,
        profile_summary=summary,
        recommended_product_ids=[p.id for p in top_products],
    )
    db.add(quiz)

    prof = db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).first()
    if prof:
        prof.preferred_style = payload.preferred_style
        prof.preferred_fit = payload.preferred_fit
        prof.preferred_colors = payload.preferred_colors
        prof.preferred_occasions = payload.occasions
    db.commit()

    return {
        "id": quiz.id,
        "profile_summary": summary,
        "preferred_style": quiz.preferred_style,
        "aesthetic": quiz.aesthetic,
        "preferred_fit": quiz.preferred_fit,
        "preferred_colors": quiz.preferred_colors,
        "occasions": quiz.occasions,
        "budget_range": quiz.budget_range,
        "recommended_products": [serialize_product(p) for p in top_products],
    }


@router.get("/quiz/latest")
def get_latest_quiz(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    quiz = (
        db.query(FashionQuizResult)
        .filter(FashionQuizResult.user_id == user.id)
        .order_by(FashionQuizResult.created_at.desc())
        .first()
    )
    if not quiz:
        return {"result": None}
    products = []
    if quiz.recommended_product_ids:
        rows = (
            db.query(Product)
            .options(joinedload(Product.category), joinedload(Product.images), joinedload(Product.variants).joinedload(ProductVariant.inventory))
            .filter(Product.id.in_(quiz.recommended_product_ids))
            .all()
        )
        order = {pid: i for i, pid in enumerate(quiz.recommended_product_ids)}
        products = [serialize_product(p) for p in sorted(rows, key=lambda p: order[p.id]) if p.is_active]
    return {
        "result": {
            "id": quiz.id,
            "preferred_style": quiz.preferred_style,
            "aesthetic": quiz.aesthetic,
            "preferred_colors": quiz.preferred_colors or [],
            "occasions": quiz.occasions or [],
            "budget_range": quiz.budget_range,
            "preferred_fit": quiz.preferred_fit,
            "profile_summary": quiz.profile_summary,
            "recommended_products": products,
            "created_at": quiz.created_at,
        }
    }


# Mix & Match Saved Outfits
def _resolve_outfit(db: Session, outfit: SavedOutfit) -> dict:
    """Prices and stock come from the catalogue today, not from the day the outfit was saved."""
    ids = [i["product_id"] for i in outfit.items]
    products = {
        p.id: p
        for p in db.query(Product)
        .options(joinedload(Product.category), joinedload(Product.collection), selectinload(Product.images), selectinload(Product.variants).joinedload(ProductVariant.inventory))
        .filter(Product.id.in_(ids), Product.is_active.is_(True))
    }
    pieces = [{"variant_id": i.get("variant_id"), "product": serialize_product(products[i["product_id"]])} for i in outfit.items if i["product_id"] in products]
    total = 0.0
    for i in outfit.items:
        if i["product_id"] in products:
            p = products[i["product_id"]]
            total += float(unit_price(p, next((v for v in p.variants if v.id == i.get("variant_id")), None)))
    return {
        "id": outfit.id,
        "name": outfit.name,
        "occasion": outfit.occasion,
        "pieces": pieces,
        "unavailable_count": len(outfit.items) - len(pieces),
        "total_price": total,
        "share_token": outfit.share_token if outfit.is_public else None,
        "created_at": outfit.created_at,
    }


@router.get("/outfits")
def list_saved_outfits(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    outfits = db.query(SavedOutfit).filter(SavedOutfit.user_id == user.id).order_by(SavedOutfit.created_at.desc()).limit(50).all()
    return [_resolve_outfit(db, o) for o in outfits]


@router.post("/outfits", status_code=status.HTTP_201_CREATED)
def save_outfit(payload: SaveOutfitIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = []
    for item in payload.items:
        product = db.query(Product).filter(Product.id == item.product_id, Product.is_active.is_(True)).first()
        if not product:
            raise HTTPException(status_code=404, detail="One of these pieces is no longer available.")
        variant = db.get(ProductVariant, item.variant_id) if item.variant_id else None
        items.append({"slot": product.outfit_slot, "product_id": product.id, "variant_id": variant.id if variant and variant.product_id == product.id else None})
    outfit = SavedOutfit(
        user_id=user.id,
        name=sanitize_text(payload.name) or payload.name,
        occasion=payload.occasion,
        items=items,
        share_token=secrets.token_urlsafe(12),
        is_public=payload.is_public,
    )
    db.add(outfit)
    db.commit()
    return {"id": outfit.id, "share_token": outfit.share_token, "message": "Outfit saved."}


@router.get("/outfits/share/{share_token}")
def get_shared_outfit(share_token: str, db: Session = Depends(get_db)):
    outfit = db.query(SavedOutfit).filter(SavedOutfit.share_token == share_token, SavedOutfit.is_public.is_(True)).first()
    if not outfit:
        raise HTTPException(status_code=404, detail="Shared outfit not found.")
    return _resolve_outfit(db, outfit)


@router.delete("/outfits/{outfit_id}")
def delete_outfit(outfit_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    outfit = db.query(SavedOutfit).filter(SavedOutfit.id == outfit_id, SavedOutfit.user_id == user.id).first()
    if not outfit:
        raise HTTPException(status_code=404, detail="Outfit not found.")
    db.delete(outfit)
    db.commit()
    return {"message": "Saved outfit removed."}
