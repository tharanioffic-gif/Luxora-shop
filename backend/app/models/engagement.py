from sqlalchemy import (
    Boolean, CheckConstraint, Column, ForeignKey, Integer, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, UTCDateTime
from app.core.security import new_id, utcnow


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_review_rating_range"),
        UniqueConstraint("product_id", "user_id", name="uq_review_product_user"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True)
    rating = Column(Integer, nullable=False)
    title = Column(String(140), default="")
    body = Column(Text, nullable=False)
    photos = Column(JSON, default=list)
    is_verified_purchase = Column(Boolean, default=False, nullable=False)
    is_approved = Column(Boolean, default=True, nullable=False)
    helpful_count = Column(Integer, default=0, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    product = relationship("Product", back_populates="reviews")
    user = relationship("User")


class ReviewVote(Base):
    __tablename__ = "review_votes"
    __table_args__ = (
        UniqueConstraint("review_id", "user_id", name="uq_review_vote_user"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    review_id = Column(String(36), ForeignKey("reviews.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class RewardAccount(Base):
    __tablename__ = "reward_accounts"
    __table_args__ = (
        CheckConstraint("points_balance >= 0", name="ck_reward_balance_non_neg"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    points_balance = Column(Integer, default=0, nullable=False)
    lifetime_points = Column(Integer, default=0, nullable=False)
    tier = Column(String(20), default="Bronze", nullable=False)  # Bronze, Silver, Gold, Platinum
    birthday_bonus_year = Column(Integer, nullable=True)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="reward_account")
    transactions = relationship("RewardTransaction", back_populates="account", cascade="all, delete-orphan")


class RewardTransaction(Base):
    __tablename__ = "reward_transactions"

    id = Column(String(36), primary_key=True, default=new_id)
    account_id = Column(String(36), ForeignKey("reward_accounts.id", ondelete="CASCADE"), nullable=False, index=True)
    tx_type = Column(String(30), nullable=False)  # earn_purchase, redeem, referral, birthday, admin_adjust, refund_reversal
    points = Column(Integer, nullable=False)  # positive earn, negative redeem
    balance_after = Column(Integer, nullable=False)
    description = Column(String(255), nullable=False)
    reference_id = Column(String(80), nullable=True)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    account = relationship("RewardAccount", back_populates="transactions")


class SavedOutfit(Base):
    __tablename__ = "saved_outfits"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    occasion = Column(String(50), default="casual")
    items = Column(JSON, nullable=False)  # [{"slot":"top","product_id":"...","variant_id":"...","color":"..."}]
    total_price = Column(String(20), default="0")
    share_token = Column(String(32), unique=True, nullable=False, index=True)
    is_public = Column(Boolean, default=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class FashionQuizResult(Base):
    __tablename__ = "fashion_quiz_results"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    preferred_style = Column(String(50), nullable=False)
    aesthetic = Column(String(50), nullable=False)
    preferred_colors = Column(JSON, default=list)
    occasions = Column(JSON, default=list)
    budget_range = Column(String(40), nullable=False)
    preferred_fit = Column(String(30), nullable=False)
    profile_summary = Column(Text, default="")
    recommended_product_ids = Column(JSON, default=list)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class AIRecommendation(Base):
    __tablename__ = "ai_recommendations"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    prompt = Column(Text, nullable=False)
    response_text = Column(Text, nullable=False)
    recommended_product_ids = Column(JSON, default=list)
    provider = Column(String(40), default="catalog_fallback", nullable=False)
    occasion = Column(String(40), nullable=True)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class TryOnJob(Base):
    __tablename__ = "try_on_jobs"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    source_photo_url = Column(String(500), nullable=False)
    source_photo_key = Column(String(255), nullable=True)
    result_image_url = Column(String(500), nullable=True)
    status = Column(String(30), default="setup_required", nullable=False)  # setup_required, queued, processing, completed, failed
    provider = Column(String(40), default="unconfigured", nullable=False)
    provider_job_id = Column(String(120), nullable=True)
    error_message = Column(Text, nullable=True)
    is_saved = Column(Boolean, default=False, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class BackInStockAlert(Base):
    __tablename__ = "back_in_stock_alerts"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    email = Column(String(255), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=True)
    collection_id = Column(String(36), ForeignKey("collections.id", ondelete="CASCADE"), nullable=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="CASCADE"), nullable=True)
    alert_type = Column(String(30), default="back_in_stock", nullable=False)  # back_in_stock, collection_launch
    is_sent = Column(Boolean, default=False, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)
