from sqlalchemy import (
    Boolean, CheckConstraint, Column, Float, ForeignKey, Index, Integer, JSON, Numeric, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base, UTCDateTime
from app.core.security import new_id, utcnow


class Category(Base):
    __tablename__ = "categories"

    id = Column(String(36), primary_key=True, default=new_id)
    name = Column(String(80), unique=True, nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    description = Column(Text, default="")
    image_url = Column(String(500), nullable=True)
    parent_id = Column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    sort_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    products = relationship("Product", back_populates="category")


class Collection(Base):
    __tablename__ = "collections"

    id = Column(String(36), primary_key=True, default=new_id)
    name = Column(String(120), unique=True, nullable=False)
    slug = Column(String(140), unique=True, nullable=False, index=True)
    description = Column(Text, default="")
    banner_image_url = Column(String(500), nullable=True)
    season = Column(String(60), nullable=True)  # Spring/Summer 2026, Autumn/Winter, etc.
    is_exclusive = Column(Boolean, default=False, nullable=False)
    is_limited_edition = Column(Boolean, default=False, nullable=False)
    is_featured = Column(Boolean, default=False, nullable=False)
    early_access_tier = Column(String(20), nullable=True)  # Gold, Platinum
    launch_at = Column(UTCDateTime, nullable=True, index=True)
    ends_at = Column(UTCDateTime, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    products = relationship("Product", back_populates="collection")


class SizeChart(Base):
    __tablename__ = "size_charts"

    id = Column(String(36), primary_key=True, default=new_id)
    name = Column(String(100), unique=True, nullable=False)
    category_type = Column(String(50), nullable=False, index=True)  # tops, dresses, bottoms, jackets, ethnic, kids
    unit = Column(String(10), default="cm", nullable=False)
    measurements = Column(JSON, nullable=False)  # [{"size":"S","chest":[84,89],"waist":[66,71],"hip":[90,95],"height":[158,166],"weight":[48,56]},...]
    fit_notes = Column(Text, default="True to tailored luxury sizing. Size up for a relaxed silhouette.")
    created_at = Column(UTCDateTime, default=utcnow, nullable=False)

    products = relationship("Product", back_populates="size_chart")


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("price >= 0", name="ck_product_price_non_neg"),
        CheckConstraint("discount_price IS NULL OR (discount_price >= 0 AND discount_price <= price)", name="ck_product_discount_valid"),
        Index("ix_products_catalog", "is_active", "category_id", "price"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    sku = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(180), nullable=False, index=True)
    slug = Column(String(200), unique=True, nullable=False, index=True)
    brand = Column(String(80), default="LUXORA", nullable=False, index=True)
    category_id = Column(String(36), ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False, index=True)
    collection_id = Column(String(36), ForeignKey("collections.id", ondelete="SET NULL"), nullable=True, index=True)
    size_chart_id = Column(String(36), ForeignKey("size_charts.id", ondelete="SET NULL"), nullable=True)

    gender = Column(String(20), default="women", nullable=False, index=True)  # women, men, kids, unisex
    price = Column(Numeric(10, 2), nullable=False)
    discount_price = Column(Numeric(10, 2), nullable=True)
    gst_rate = Column(Numeric(5, 4), nullable=True)  # overrides the apparel slabs, e.g. 0.03 for jewellery
    description = Column(Text, nullable=False)
    fabric_details = Column(Text, default="")
    care_instructions = Column(Text, default="Dry clean recommended. Steam gently on low heat.")
    video_url = Column(String(500), nullable=True)

    occasions = Column(JSON, default=list)   # ["casual","office","party","wedding","vacation"]
    style_tags = Column(JSON, default=list)  # ["minimalist","luxury","chic","streetwear",...]
    outfit_slot = Column(String(30), default="top")  # top, bottom, dress, jacket, accessory

    is_featured = Column(Boolean, default=False, nullable=False, index=True)
    is_new_arrival = Column(Boolean, default=False, nullable=False, index=True)
    is_best_seller = Column(Boolean, default=False, nullable=False, index=True)
    is_trending = Column(Boolean, default=False, nullable=False, index=True)
    is_limited_edition = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    rating_avg = Column(Float, default=0.0, nullable=False)
    review_count = Column(Integer, default=0, nullable=False)
    sold_count = Column(Integer, default=0, nullable=False)

    created_at = Column(UTCDateTime, default=utcnow, nullable=False, index=True)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    category = relationship("Category", back_populates="products")
    collection = relationship("Collection", back_populates="products")
    size_chart = relationship("SizeChart", back_populates="products")
    images = relationship("ProductImage", back_populates="product", order_by="ProductImage.sort_order", cascade="all, delete-orphan")
    variants = relationship("ProductVariant", back_populates="product", cascade="all, delete-orphan")
    reviews = relationship("Review", back_populates="product", cascade="all, delete-orphan")


class ProductImage(Base):
    __tablename__ = "product_images"

    id = Column(String(36), primary_key=True, default=new_id)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    url = Column(String(500), nullable=False)
    alt_text = Column(String(200), default="")
    color = Column(String(40), nullable=True)
    is_primary = Column(Boolean, default=False, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)

    product = relationship("Product", back_populates="images")


class ProductVariant(Base):
    __tablename__ = "product_variants"
    __table_args__ = (
        UniqueConstraint("product_id", "size", "color", name="uq_product_variant_size_color"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    product_id = Column(String(36), ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    sku = Column(String(80), unique=True, nullable=False, index=True)
    size = Column(String(20), nullable=False, index=True)
    color = Column(String(40), nullable=False, index=True)
    color_hex = Column(String(12), default="#1A1A1A", nullable=False)
    price_override = Column(Numeric(10, 2), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    product = relationship("Product", back_populates="variants")
    inventory = relationship("Inventory", back_populates="variant", uselist=False, cascade="all, delete-orphan")


class Inventory(Base):
    __tablename__ = "inventory"
    __table_args__ = (
        CheckConstraint("quantity >= 0", name="ck_inventory_qty_non_neg"),
        CheckConstraint("reserved_quantity >= 0", name="ck_inventory_reserved_non_neg"),
    )

    id = Column(String(36), primary_key=True, default=new_id)
    variant_id = Column(String(36), ForeignKey("product_variants.id", ondelete="CASCADE"), unique=True, nullable=False)
    quantity = Column(Integer, default=0, nullable=False)
    reserved_quantity = Column(Integer, default=0, nullable=False)
    low_stock_threshold = Column(Integer, default=5, nullable=False)
    updated_at = Column(UTCDateTime, default=utcnow, onupdate=utcnow, nullable=False)

    variant = relationship("ProductVariant", back_populates="inventory")

    @property
    def available(self) -> int:
        return max(0, int(self.quantity) - int(self.reserved_quantity))
