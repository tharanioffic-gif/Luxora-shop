from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import desc
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.core.database import get_db
from app.core.security import sanitize_text, validate_upload_file
from app.models.community import CommunityComment, CommunityPost, PostLike, PostReport, SavedPost
from app.models.catalog import Product
from app.models.user import User
from app.schemas.community import CommentIn, CommunityPostIn, ReportPostIn
from app.services.cloudinary_service import is_uploaded_image, upload_media

router = APIRouter(prefix="/community", tags=["Fashion Community"])


@router.get("/posts")
def list_posts(
    saved: bool = False,
    post: str | None = None,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    query = (
        db.query(CommunityPost)
        .options(
            joinedload(CommunityPost.user),
            joinedload(CommunityPost.comments).joinedload(CommunityComment.user),
        )
        .filter(CommunityPost.is_approved.is_(True))
    )
    if post:
        query = query.filter(CommunityPost.id == post)
    if saved:
        if not user:
            raise HTTPException(status_code=401, detail="Sign in to see saved looks.")
        query = query.filter(CommunityPost.id.in_(db.query(SavedPost.post_id).filter(SavedPost.user_id == user.id)))
    posts = query.order_by(desc(CommunityPost.created_at)).limit(50).all()
    tagged = {i for p in posts for i in (p.tagged_product_ids or [])}
    products = {p.id: {"id": p.id, "name": p.name, "slug": p.slug} for p in db.query(Product).filter(Product.id.in_(tagged), Product.is_active.is_(True))}
    liked_ids = set()
    saved_ids = set()
    if user:
        liked_ids = {r.post_id for r in db.query(PostLike).filter(PostLike.user_id == user.id).all()}
        saved_ids = {r.post_id for r in db.query(SavedPost).filter(SavedPost.user_id == user.id).all()}

    return [
        {
            "id": p.id,
            "is_mine": bool(user and p.user_id == user.id),
            "author_name": p.user.full_name if p.user else "LUXORA Member",
            "caption": p.caption,
            "image_url": p.image_url,
            "style_tag": p.style_tag,
            "occasion": p.occasion,
            "tagged_products": [products[i] for i in (p.tagged_product_ids or []) if i in products],
            "likes_count": p.likes_count,
            "comments_count": p.comments_count,
            "liked_by_me": p.id in liked_ids,
            "saved_by_me": p.id in saved_ids,
            "created_at": p.created_at,
            "comments": [
                {
                    "id": c.id,
                    "author_name": c.user.full_name if c.user else "Member",
                    "body": c.body,
                    "created_at": c.created_at,
                }
                for c in p.comments if not c.is_hidden
            ],
        }
        for p in posts
    ]


@router.post("/upload-image")
async def upload_community_image(photo: UploadFile = File(...), user: User = Depends(get_current_user)):
    content, ext, _ = await validate_upload_file(photo, allow_video=False)
    url, _ = upload_media(content, ext, folder=f"community/{user.id}", resource_type="image")
    return {"url": url}


@router.post("/posts", status_code=status.HTTP_201_CREATED)
def create_post(payload: CommunityPostIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not is_uploaded_image(payload.image_url, f"community/{user.id}"):
        raise HTTPException(status_code=400, detail="Please upload a photo of your look.")
    post = CommunityPost(
        user_id=user.id,
        caption=sanitize_text(payload.caption) or payload.caption,
        image_url=payload.image_url,
        style_tag=sanitize_text(payload.style_tag) or "Minimalist",
        occasion=sanitize_text(payload.occasion) or "Casual",
        tagged_product_ids=payload.tagged_product_ids[:5],
        is_approved=True,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return {"id": post.id, "message": "Your look is now live in the LUXORA Community."}


@router.delete("/posts/{post_id}")
def delete_own_post(post_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.user_id == user.id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    db.delete(post)
    db.commit()
    return {"message": "Your look has been removed."}


@router.post("/posts/{post_id}/like")
def toggle_like(post_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_approved.is_(True)).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    existing = db.query(PostLike).filter(PostLike.post_id == post_id, PostLike.user_id == user.id).first()
    if existing:
        db.delete(existing)
        post.likes_count = max(0, post.likes_count - 1)
        liked = False
    else:
        db.add(PostLike(post_id=post_id, user_id=user.id))
        post.likes_count += 1
        liked = True
    db.commit()
    return {"likes_count": post.likes_count, "liked": liked}


@router.post("/posts/{post_id}/save")
def toggle_save(post_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_approved.is_(True)).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    existing = db.query(SavedPost).filter(SavedPost.post_id == post_id, SavedPost.user_id == user.id).first()
    if existing:
        db.delete(existing)
        saved = False
    else:
        db.add(SavedPost(post_id=post_id, user_id=user.id))
        saved = True
    db.commit()
    return {"saved": saved}


@router.post("/posts/{post_id}/comments", status_code=status.HTTP_201_CREATED)
def add_comment(post_id: str, payload: CommentIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_approved.is_(True)).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    c = CommunityComment(post_id=post_id, user_id=user.id, body=sanitize_text(payload.body) or payload.body)
    db.add(c)
    post.comments_count += 1
    db.commit()
    return {"id": c.id, "body": c.body, "author_name": user.full_name, "created_at": c.created_at}


@router.post("/posts/{post_id}/report", status_code=status.HTTP_201_CREATED)
def report_post(post_id: str, payload: ReportPostIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_approved.is_(True)).first()
    if not post:
        raise HTTPException(status_code=404, detail="Post not found.")
    if db.query(PostReport).filter(PostReport.post_id == post_id, PostReport.reporter_id == user.id).first():
        return {"message": "You have already reported this post. Our moderators will review it."}
    db.add(PostReport(
        post_id=post_id,
        reporter_id=user.id,
        reason=sanitize_text(payload.reason) or payload.reason,
        details=sanitize_text(payload.details) or "",
        status="open",
    ))
    post.is_flagged = True
    db.commit()
    return {"message": "Thank you. Our moderation team will review this post."}
