from decimal import Decimal
from typing import List, Optional
from pydantic import AwareDatetime, BaseModel, EmailStr, Field, model_validator


GENDER = "^(women|men|kids|unisex)$"
SLOT = "^(top|bottom|dress|jacket|accessory)$"
MEDIA_URL = r"^(https://|/uploads/|/images/).+"


class ImageIn(BaseModel):
    url: str = Field(max_length=500, pattern=MEDIA_URL)
    alt_text: str = Field(default="", max_length=200)
    color: Optional[str] = Field(default=None, max_length=40)


class VariantIn(BaseModel):
    id: Optional[str] = None
    sku: Optional[str] = Field(default=None, max_length=80)
    size: str = Field(min_length=1, max_length=20)
    color: str = Field(min_length=1, max_length=40)
    color_hex: str = Field(default="#1A1A1A", pattern="^#[0-9A-Fa-f]{6}$")
    price_override: Optional[Decimal] = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    quantity: int = Field(default=0, ge=0, le=100000)
    low_stock_threshold: int = Field(default=5, ge=0, le=10000)


class ProductIn(BaseModel):
    """The whole editable product. The admin form loads it, edits it and sends it back."""

    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=180)
    brand: str = Field(default="LUXORA", min_length=1, max_length=80)
    category_id: str
    collection_id: Optional[str] = None
    size_chart_id: Optional[str] = None
    gender: str = Field(default="women", pattern=GENDER)
    price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    discount_price: Optional[Decimal] = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    gst_rate: Optional[Decimal] = Field(default=None, ge=0, le=Decimal("0.4"))
    description: str = Field(min_length=10, max_length=5000)
    fabric_details: str = Field(default="", max_length=2000)
    care_instructions: str = Field(default="", max_length=2000)
    video_url: Optional[str] = Field(default=None, max_length=500, pattern=MEDIA_URL)
    occasions: List[str] = []
    style_tags: List[str] = []
    outfit_slot: str = Field(default="top", pattern=SLOT)
    is_featured: bool = False
    is_new_arrival: bool = False
    is_best_seller: bool = False
    is_trending: bool = False
    is_limited_edition: bool = False
    is_active: bool = True
    images: List[ImageIn] = Field(min_length=1, max_length=12)
    variants: List[VariantIn] = Field(min_length=1, max_length=120)

    @model_validator(mode="after")
    def check_consistency(self):
        if self.discount_price is not None and self.discount_price >= self.price:
            raise ValueError("The sale price must be lower than the regular price.")
        keys = [(v.size.strip().lower(), v.color.strip().lower()) for v in self.variants]
        if len(keys) != len(set(keys)):
            raise ValueError("Each size and colour combination can only appear once.")
        return self


class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=1000)
    image_url: Optional[str] = Field(default=None, max_length=500, pattern=MEDIA_URL)
    sort_order: int = 0
    is_active: bool = True


class CollectionIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    banner_image_url: Optional[str] = Field(default=None, max_length=500, pattern=MEDIA_URL)
    season: Optional[str] = Field(default=None, max_length=60)
    is_exclusive: bool = False
    is_limited_edition: bool = False
    is_featured: bool = False
    early_access_tier: Optional[str] = Field(default=None, pattern="^(Silver|Gold|Platinum)$")
    launch_at: Optional[AwareDatetime] = None
    ends_at: Optional[AwareDatetime] = None
    is_active: bool = True


class SizeRowIn(BaseModel):
    size: str = Field(min_length=1, max_length=20)
    chest: tuple[float, float]
    waist: tuple[float, float]
    hip: tuple[float, float]
    height: tuple[float, float]
    weight: tuple[float, float]

    @model_validator(mode="after")
    def check_ranges(self):
        for name in ("chest", "waist", "hip", "height", "weight"):
            low, high = getattr(self, name)
            if not 0 < low <= high:
                raise ValueError(f"{self.size}: {name} must run from a smaller to a larger positive number.")
        return self


class SizeChartIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    category_type: str = Field(pattern="^(tops|dresses|bottoms|jackets|ethnic|kids)$")
    measurements: List[SizeRowIn] = Field(min_length=1, max_length=20)
    fit_notes: str = Field(default="", max_length=1000)


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str = Field(default="", max_length=140)
    body: str = Field(min_length=5, max_length=2000)
    photos: List[str] = Field(default=[], max_length=4)


class NotifyMeIn(BaseModel):
    email: EmailStr
    product_id: Optional[str] = None
    collection_id: Optional[str] = None
    variant_id: Optional[str] = None
    alert_type: str = Field(default="collection_launch", pattern="^(collection_launch|back_in_stock)$")
