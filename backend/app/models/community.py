from sqlalchemy import (
    Boolean, Column, ForeignKey, Integer, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, UTCDateTime
from app.core.security import generate_secure_token, new_id, utcnow


class CommunityPost(Base):
    __tablename__ = "community_posts"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    caption = Column(Text, nullable=False)
    image_url = Column(String(500), nullable=False)
    style_tag = Column(String(50), default="Minimalist")
    occasion = Column(String(50), default="Casual")
    tagged_product_ids = Column(JSON, default=list)
    likes_count = Column(Integer, default=0, nullable=False)
    comments_count = Column(Integer, default=0, nullable=False)
    is_approved = Column(Boolean, default=True, nullable=False)
    is_flagged = Column(Boolean, default=False, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False, index=True)

    user = relationship("User")
    comments = relationship("CommunityComment", back_populates="post", cascade="all, delete-orphan")


class CommunityComment(Base):
    __tablename__ = "community_comments"

    id = Column(String(36), primary_key=True, default=new_id)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    body = Column(Text, nullable=False)
    is_hidden = Column(Boolean, default=False, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    post = relationship("CommunityPost", back_populates="comments")
    user = relationship("User")


class PostLike(Base):
    __tablename__ = "post_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_post_like_user"),)

    id = Column(String(36), primary_key=True, default=new_id)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class SavedPost(Base):
    __tablename__ = "saved_posts"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_saved_post_user"),)

    id = Column(String(36), primary_key=True, default=new_id)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class PostReport(Base):
    __tablename__ = "post_reports"

    id = Column(String(36), primary_key=True, default=new_id)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    reporter_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reason = Column(String(120), nullable=False)
    details = Column(Text, default="")
    status = Column(String(20), default="open", nullable=False)  # open, reviewed, dismissed, actioned
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(40), default="order", nullable=False)  # order, shipping, promo, loyalty, restock, drop, system
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    link = Column(String(255), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False, index=True)


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    order_updates = Column(Boolean, default=True, nullable=False)
    shipping_updates = Column(Boolean, default=True, nullable=False)
    promo_emails = Column(Boolean, default=True, nullable=False)
    restock_alerts = Column(Boolean, default=True, nullable=False)
    collection_drops = Column(Boolean, default=True, nullable=False)
    loyalty_alerts = Column(Boolean, default=True, nullable=False)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="notification_preferences")


class NewsletterSubscription(Base):
    __tablename__ = "newsletter_subscriptions"

    id = Column(String(36), primary_key=True, default=new_id)
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(120), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    unsubscribe_token = Column(String(64), nullable=True, unique=True, default=lambda: generate_secure_token(24))
    subscribed_at = Column(UTCDateTime, default=utcnow, nullable=False)


class NewsletterCampaign(Base):
    __tablename__ = "newsletter_campaigns"

    id = Column(String(36), primary_key=True, default=new_id)
    subject = Column(String(160), nullable=False)
    body = Column(Text, nullable=False)
    recipient_count = Column(Integer, default=0, nullable=False)
    delivery = Column(String(20), default="smtp", nullable=False)  # smtp, not_sent (no mail server configured)
    created_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=new_id)
    actor_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_email = Column(String(255), nullable=True)
    action = Column(String(80), nullable=False, index=True)
    entity_type = Column(String(50), nullable=False)
    entity_id = Column(String(80), nullable=True)
    details = Column(JSON, default=dict)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False, index=True)
