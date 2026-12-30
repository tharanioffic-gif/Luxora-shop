"""In-app notifications, their matching emails, and the audit log.

Emails are queued on the session and only leave after the transaction commits, so a rolled-back
checkout can never send a confirmation.
"""
import html

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.catalog import Collection, Product, ProductVariant
from app.models.commerce import Wishlist, WishlistItem
from app.models.community import AuditLog, Notification, NotificationPreference
from app.models.engagement import BackInStockAlert
from app.models.user import User
from app.services.email_service import send_email

# Notification category -> the preference switch that controls it. "system" cannot be turned off.
PREFERENCE_FOR = {
    "order": "order_updates",
    "shipping": "shipping_updates",
    "promo": "promo_emails",
    "restock": "restock_alerts",
    "drop": "collection_drops",
    "loyalty": "loyalty_alerts",
}


def queue_email(db: Session, to: str, subject: str, body_html: str) -> None:
    db.info.setdefault("outbox", []).append((to, subject, body_html))


@event.listens_for(Session, "after_commit")
def _deliver_outbox(session: Session) -> None:
    for to, subject, body in session.info.pop("outbox", []):
        send_email(to, subject, body)


@event.listens_for(Session, "after_rollback")
def _discard_outbox(session: Session) -> None:
    session.info.pop("outbox", None)


def _allows(db: Session, user_id: str, category: str) -> bool:
    field = PREFERENCE_FOR.get(category)
    if not field:
        return True
    pref = db.query(NotificationPreference).filter(NotificationPreference.user_id == user_id).first()
    return pref is None or bool(getattr(pref, field))


def email_body(message: str, link: str | None, label: str = "View details") -> str:
    body = f"<p>{html.escape(message)}</p>"
    if link:
        url = html.escape(f"{settings.FRONTEND_URL.rstrip('/')}{link}", quote=True)
        body += f'<p><a href="{url}" style="color:#9A7B3E;">{html.escape(label)} →</a></p>'
    return body


def create_notification(
    db: Session,
    user_id: str,
    category: str,
    title: str,
    message: str,
    link: str | None = None,
    email: bool = True,
) -> Notification | None:
    """Create an in-app notification and queue its email, honouring the customer's preferences."""
    if not _allows(db, user_id, category):
        return None
    note = Notification(user_id=user_id, category=category, title=title[:160], message=message, link=link)
    db.add(note)
    db.flush()
    if email:
        user = db.get(User, user_id)
        if user and user.is_active:
            queue_email(db, user.email, title, email_body(message, link))
    return note


def _alert_subscriber(db: Session, alert: BackInStockAlert, category: str, title: str, message: str, link: str) -> None:
    if alert.user_id:
        create_notification(db, alert.user_id, category, title, message, link)
    else:
        queue_email(db, alert.email, title, email_body(message, link))
    alert.is_sent = True


def notify_restock(db: Session, variant: ProductVariant) -> int:
    """Tell everyone waiting on this variant, plus wishlists that asked for restock alerts."""
    product: Product = variant.product
    title = f"Back in stock: {product.name}"
    message = f"{product.name} in {variant.color}, size {variant.size}, is available again."
    link = f"/product/{product.slug}"
    sent_users: set[str] = set()
    count = 0
    alerts = (
        db.query(BackInStockAlert)
        .filter(
            BackInStockAlert.alert_type == "back_in_stock",
            BackInStockAlert.is_sent.is_(False),
            BackInStockAlert.product_id == product.id,
            (BackInStockAlert.variant_id == variant.id) | (BackInStockAlert.variant_id.is_(None)),
        )
        .all()
    )
    for alert in alerts:
        _alert_subscriber(db, alert, "restock", title, message, link)
        if alert.user_id:
            sent_users.add(alert.user_id)
        count += 1
    wishers = (
        db.query(Wishlist.user_id)
        .join(WishlistItem, WishlistItem.wishlist_id == Wishlist.id)
        .filter(
            WishlistItem.product_id == product.id,
            WishlistItem.notify_on_restock.is_(True),
            (WishlistItem.variant_id == variant.id) | (WishlistItem.variant_id.is_(None)),
        )
        .all()
    )
    for (user_id,) in wishers:
        if user_id not in sent_users:
            create_notification(db, user_id, "restock", title, message, link)
            count += 1
    return count


def notify_price_drop(db: Session, product: Product, old_price, new_price) -> int:
    if new_price >= old_price:
        return 0
    wishers = (
        db.query(Wishlist.user_id)
        .join(WishlistItem, WishlistItem.wishlist_id == Wishlist.id)
        .filter(WishlistItem.product_id == product.id)
        .all()
    )
    for (user_id,) in wishers:
        create_notification(
            db, user_id, "promo", f"Price drop: {product.name}",
            f"{product.name} from your wishlist is now ₹{new_price:,.0f}, down from ₹{old_price:,.0f}.",
            f"/product/{product.slug}",
        )
    return len(wishers)


def notify_collection_launch(db: Session, collection: Collection) -> int:
    alerts = (
        db.query(BackInStockAlert)
        .filter(
            BackInStockAlert.alert_type == "collection_launch",
            BackInStockAlert.is_sent.is_(False),
            BackInStockAlert.collection_id == collection.id,
        )
        .with_for_update(skip_locked=True)
        .all()
    )
    for alert in alerts:
        _alert_subscriber(
            db, alert, "drop", f"Now live: {collection.name}",
            f"{collection.name} has launched. Quantities are limited.", f"/shop?collection={collection.slug}",
        )
    return len(alerts)


def log_audit(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    actor_id: str | None = None,
    actor_email: str | None = None,
    details: dict | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        actor_email=actor_email,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    db.flush()
    return entry
