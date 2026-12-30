from sqlalchemy import (
    Boolean, CheckConstraint, Column, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, UTCDateTime
from app.core.security import new_id, utcnow


class Cart(Base):
    __tablename__ = "carts"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    coupon_code = Column(String(40), nullable=True)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="cart")
    items = relationship("CartItem", back_populates="cart", cascade="all, delete-orphan")


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("cart_id", "variant_id", name="uq_cart_variant"),
        CheckConstraint("quantity > 0", name="ck_cart_item_qty_pos"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    cart_id = Column(String(36), ForeignKey("carts.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="CASCADE"), nullable=False)
    quantity = Column(Integer, default=1, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    cart = relationship("Cart", back_populates="items")
    product = relationship("Product")
    variant = relationship("ProductVariant")


class Wishlist(Base):
    __tablename__ = "wishlists"

    id = Column(String(36), primary_key=True, default=new_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    user = relationship("User", back_populates="wishlist")
    items = relationship("WishlistItem", back_populates="wishlist", cascade="all, delete-orphan")


class WishlistItem(Base):
    __tablename__ = "wishlist_items"
    __table_args__ = (
        UniqueConstraint("wishlist_id", "product_id", name="uq_wishlist_product"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    wishlist_id = Column(String(36), ForeignKey("wishlists.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    saved_price = Column(Numeric(10, 2), nullable=True)
    notify_on_restock = Column(Boolean, default=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    wishlist = relationship("Wishlist", back_populates="items")
    product = relationship("Product")


class Coupon(Base):
    __tablename__ = "coupons"

    id = Column(String(36), primary_key=True, default=new_id)
    code = Column(String(40), unique=True, nullable=False, index=True)
    description = Column(String(255), default="")
    discount_type = Column(String(20), nullable=False)  # percent, fixed, free_shipping
    discount_value = Column(Numeric(10, 2), default=0, nullable=False)
    min_order_amount = Column(Numeric(10, 2), default=0, nullable=False)
    max_discount_amount = Column(Numeric(10, 2), nullable=True)
    usage_limit = Column(Integer, nullable=True)
    per_user_limit = Column(Integer, default=1, nullable=False)
    used_count = Column(Integer, default=0, nullable=False)
    starts_at = Column(UTCDateTime, nullable=True)
    expires_at = Column(UTCDateTime, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)


class CouponUsage(Base):
    __tablename__ = "coupon_usages"

    id = Column(String(36), primary_key=True, default=new_id)
    coupon_id = Column(String(36), ForeignKey("coupons.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    discount_applied = Column(Numeric(10, 2), nullable=False)
    used_at = Column(UTCDateTime, default=utcnow, nullable=False)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        Index("ix_orders_user_status", "user_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    order_number = Column(String(32), unique=True, nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    status = Column(String(30), default="pending_payment", nullable=False, index=True)
    # Allowed values and transitions live in services/order_service.py

    payment_method = Column(String(20), nullable=False)  # razorpay, cod
    payment_status = Column(String(20), default="pending", nullable=False, index=True)  # pending, paid, failed, refund_pending, refunded
    delivery_option = Column(String(20), default="standard", nullable=False)  # standard, express

    shipping_address = Column(JSON, nullable=False)
    coupon_code = Column(String(40), nullable=True)

    subtotal = Column(Numeric(10, 2), nullable=False)
    discount_amount = Column(Numeric(10, 2), default=0, nullable=False)
    loyalty_discount = Column(Numeric(10, 2), default=0, nullable=False)
    loyalty_points_used = Column(Integer, default=0, nullable=False)
    loyalty_points_earned = Column(Integer, default=0, nullable=False)
    shipping_amount = Column(Numeric(10, 2), default=0, nullable=False)
    tax_amount = Column(Numeric(10, 2), default=0, nullable=False)
    total_amount = Column(Numeric(10, 2), nullable=False)

    tracking_number = Column(String(80), nullable=True)
    notes = Column(Text, default="")
    status_history = Column(JSON, default=list)  # [{"status":"confirmed","at":"...","note":"..."}]
    cancelled_reason = Column(Text, nullable=True)

    created_at = Column(UTCDateTime, default=utcnow, nullable=False, index=True)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="orders")
    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    payments = relationship("Payment", back_populates="order", cascade="all, delete-orphan")
    return_requests = relationship("ReturnRequest", back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(String(36), primary_key=True, default=new_id)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="SET NULL"), nullable=True)
    product_name = Column(String(180), nullable=False)
    sku = Column(String(80), nullable=False)
    size = Column(String(20), nullable=False)
    color = Column(String(40), nullable=False)
    image_url = Column(String(500), nullable=True)
    unit_price = Column(Numeric(10, 2), nullable=False)
    quantity = Column(Integer, nullable=False)
    line_total = Column(Numeric(10, 2), nullable=False)
    gst_rate = Column(Numeric(5, 4), nullable=True)
    tax_amount = Column(Numeric(10, 2), nullable=True)

    order = relationship("Order", back_populates="items")


class Payment(Base):
    __tablename__ = "payments"

    id = Column(String(36), primary_key=True, default=new_id)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = Column(String(30), default="razorpay", nullable=False)  # razorpay, cod
    provider_order_id = Column(String(120), nullable=True, index=True)
    provider_payment_id = Column(String(120), nullable=True, unique=True)
    provider_signature = Column(String(255), nullable=True)
    amount = Column(Numeric(10, 2), nullable=False)
    currency = Column(String(10), default="INR", nullable=False)
    status = Column(String(20), default="created", nullable=False)  # created, paid, failed, refunded
    method = Column(String(40), nullable=True)  # upi, card, netbanking, cod
    raw_meta = Column(JSON, default=dict)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="payments")
    refunds = relationship("Refund", back_populates="payment", cascade="all, delete-orphan")


class ReturnRequest(Base):
    __tablename__ = "return_requests"

    id = Column(String(36), primary_key=True, default=new_id)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    request_type = Column(String(20), default="return", nullable=False)  # return, exchange
    reason = Column(String(120), nullable=False)
    details = Column(Text, default="")
    status = Column(String(30), default="requested", nullable=False)  # requested, approved, rejected, picked_up, refunded, completed
    admin_note = Column(Text, default="")
    exchange_item_id = Column(String(36), ForeignKey("order_items.id", name="fk_return_exchange_item", ondelete="SET NULL"), nullable=True)
    exchange_variant_id = Column(String(36), ForeignKey("product_variants.id", name="fk_return_exchange_variant", ondelete="SET NULL"), nullable=True)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    order = relationship("Order", back_populates="return_requests")


class Refund(Base):
    __tablename__ = "refunds"

    id = Column(String(36), primary_key=True, default=new_id)
    payment_id = Column(String(36), ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id = Column(String(36), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    provider_refund_id = Column(String(120), nullable=True)
    amount = Column(Numeric(10, 2), nullable=False)
    reason = Column(String(255), default="")
    status = Column(String(30), default="pending", nullable=False)  # initiated, pending, processed, failed, manual
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    payment = relationship("Payment", back_populates="refunds")
