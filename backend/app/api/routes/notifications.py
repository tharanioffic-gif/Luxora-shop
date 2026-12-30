from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import sanitize_text
from app.models.community import NewsletterSubscription, Notification, NotificationPreference
from app.models.user import User
from app.schemas.community import NewsletterIn, NotificationPrefsUpdate

router = APIRouter(tags=["Notifications & Newsletter"])


@router.get("/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    unread = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(False)).count()
    return {
        "unread_count": unread,
        "items": [
            {
                "id": r.id,
                "category": r.category,
                "title": r.title,
                "message": r.message,
                "link": r.link,
                "is_read": r.is_read,
                "created_at": r.created_at,
            }
            for r in rows
        ],
    }


@router.post("/notifications/{notif_id}/read")
def mark_read(notif_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"message": "Marked as read."}


@router.post("/notifications/read-all")
def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read."}


@router.get("/notifications/preferences")
def get_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user.id).first()
    if not pref:
        pref = NotificationPreference(user_id=user.id)
        db.add(pref)
        db.commit()
        db.refresh(pref)
    return {
        "order_updates": pref.order_updates,
        "shipping_updates": pref.shipping_updates,
        "promo_emails": pref.promo_emails,
        "restock_alerts": pref.restock_alerts,
        "collection_drops": pref.collection_drops,
        "loyalty_alerts": pref.loyalty_alerts,
    }


@router.put("/notifications/preferences")
def update_preferences(payload: NotificationPrefsUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user.id).first()
    if not pref:
        pref = NotificationPreference(user_id=user.id)
        db.add(pref)
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(pref, k, v)
    db.commit()
    return {"message": "Notification preferences updated."}


@router.post("/newsletter/subscribe", status_code=status.HTTP_201_CREATED)
def subscribe_newsletter(payload: NewsletterIn, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    existing = db.query(NewsletterSubscription).filter(NewsletterSubscription.email == email).first()
    if existing:
        existing.is_active = True
        db.commit()
        return {"message": "You are subscribed."}
    db.add(NewsletterSubscription(email=email, name=sanitize_text(payload.name)))
    db.commit()
    return {"message": "You are subscribed. We write when there is something worth seeing."}


@router.post("/newsletter/unsubscribe")
def unsubscribe_newsletter(token: str, db: Session = Depends(get_db)):
    subscriber = db.query(NewsletterSubscription).filter(NewsletterSubscription.unsubscribe_token == token).first()
    if not subscriber:
        raise HTTPException(status_code=404, detail="This unsubscribe link is not valid.")
    subscriber.is_active = False
    db.commit()
    return {"message": "You have been unsubscribed."}
