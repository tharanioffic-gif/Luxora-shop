from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import sanitize_text, validate_upload_file
from app.models.catalog import Product
from app.models.commerce import Order, OrderItem
from app.models.engagement import Review, ReviewVote
from app.models.user import User
from app.schemas.catalog import ReviewIn
from app.services.cloudinary_service import is_uploaded_image, upload_media

router = APIRouter(prefix="/reviews", tags=["Customer Reviews"])


def recompute_product_rating(db: Session, product_id: str) -> None:
    approved = db.query(Review).filter(Review.product_id == product_id, Review.is_approved.is_(True)).all()
    p = db.query(Product).filter(Product.id == product_id).first()
    if p:
        p.review_count = len(approved)
        p.rating_avg = round(sum(r.rating for r in approved) / len(approved), 2) if approved else 0.0


@router.get("/product/{product_id}")
def list_product_reviews(
    product_id: str,
    sort: str = Query(default="newest", pattern="^(newest|highest|lowest|helpful)$"),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Review)
        .options(joinedload(Review.user))
        .filter(Review.product_id == product_id, Review.is_approved.is_(True))
    )
    if sort == "highest":
        q = q.order_by(desc(Review.rating), desc(Review.created_at))
    elif sort == "lowest":
        q = q.order_by(Review.rating.asc(), desc(Review.created_at))
    elif sort == "helpful":
        q = q.order_by(desc(Review.helpful_count), desc(Review.created_at))
    else:
        q = q.order_by(desc(Review.created_at))
    rows = q.all()
    return [
        {
            "id": r.id,
            "product_id": r.product_id,
            "author_name": r.user.full_name if r.user else "LUXORA Client",
            "rating": r.rating,
            "title": r.title,
            "body": r.body,
            "photos": r.photos or [],
            "is_verified_purchase": r.is_verified_purchase,
            "helpful_count": r.helpful_count,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/upload-photo")
async def upload_review_photo(photo: UploadFile = File(...), user: User = Depends(get_current_user)):
    content, ext, _ = await validate_upload_file(photo)
    url, _ = upload_media(content, ext, folder=f"reviews/{user.id}")
    return {"url": url}


@router.get("/product/{product_id}/eligibility")
def review_eligibility(product_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reviewed = db.query(Review.id).filter(Review.product_id == product_id, Review.user_id == user.id).first() is not None
    bought = (
        db.query(Order.id)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .filter(Order.user_id == user.id, OrderItem.product_id == product_id, Order.status.in_(["delivered", "return_requested"]))
        .first()
        is not None
    )
    return {"can_review": bought and not reviewed, "already_reviewed": reviewed}


@router.post("/product/{product_id}", status_code=status.HTTP_201_CREATED)
def submit_review(product_id: str, payload: ReviewIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    product = db.query(Product).filter(Product.id == product_id, Product.is_active.is_(True)).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found.")

    existing = db.query(Review).filter(Review.product_id == product_id, Review.user_id == user.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="You have already submitted a review for this product.")

    # Only a delivered purchase can be reviewed, so every review carries the verified badge.
    verified_order = (
        db.query(Order)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .filter(
            Order.user_id == user.id,
            OrderItem.product_id == product_id,
            Order.status.in_(["delivered", "return_requested"]),
        )
        .first()
    )
    if not verified_order:
        raise HTTPException(status_code=403, detail="You can review this piece once your order of it has been delivered.")

    review = Review(
        product_id=product_id,
        user_id=user.id,
        order_id=verified_order.id,
        rating=payload.rating,
        title=sanitize_text(payload.title) or "",
        body=sanitize_text(payload.body) or payload.body,
        photos=[p for p in payload.photos if is_uploaded_image(p, f"reviews/{user.id}")],
        is_verified_purchase=True,
        is_approved=True,
    )
    db.add(review)
    db.flush()
    recompute_product_rating(db, product_id)
    db.commit()
    return {"id": review.id, "is_verified_purchase": review.is_verified_purchase, "message": "Thank you for sharing your review."}


@router.post("/{review_id}/helpful")
def vote_helpful(review_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise HTTPException(status_code=404, detail="Review not found.")
    existing = db.query(ReviewVote).filter(ReviewVote.review_id == review_id, ReviewVote.user_id == user.id).first()
    if existing:
        db.delete(existing)
        review.helpful_count = max(0, review.helpful_count - 1)
        voted = False
    else:
        db.add(ReviewVote(review_id=review_id, user_id=user.id))
        review.helpful_count += 1
        voted = True
    db.commit()
    return {"helpful_count": review.helpful_count, "voted": voted}
