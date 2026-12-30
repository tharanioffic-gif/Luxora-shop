from typing import List, Optional
from pydantic import AwareDatetime, BaseModel, EmailStr, Field, model_validator


class CommunityPostIn(BaseModel):
    caption: str = Field(min_length=3, max_length=1000)
    image_url: str = Field(min_length=4, max_length=500)
    style_tag: str = "Minimalist"
    occasion: str = "Casual"
    tagged_product_ids: List[str] = Field(default=[], max_length=5)


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=500)


class ReportPostIn(BaseModel):
    reason: str = Field(min_length=3, max_length=120)
    details: str = Field(default="", max_length=1000)


class NewsletterIn(BaseModel):
    email: EmailStr
    name: Optional[str] = None


class NotificationPrefsUpdate(BaseModel):
    order_updates: Optional[bool] = None
    shipping_updates: Optional[bool] = None
    promo_emails: Optional[bool] = None
    restock_alerts: Optional[bool] = None
    collection_drops: Optional[bool] = None
    loyalty_alerts: Optional[bool] = None


class CouponCreateIn(BaseModel):
    code: str = Field(min_length=3, max_length=40)
    description: str = Field(default="", max_length=255)
    discount_type: str = Field(pattern="^(percent|fixed|free_shipping)$")
    discount_value: float = Field(ge=0)
    min_order_amount: float = Field(default=0, ge=0)
    max_discount_amount: Optional[float] = Field(default=None, ge=0)
    usage_limit: Optional[int] = Field(default=None, ge=1)
    per_user_limit: int = Field(default=1, ge=1)
    starts_at: Optional[AwareDatetime] = None
    expires_at: Optional[AwareDatetime] = None
    is_active: bool = True

    @model_validator(mode="after")
    def check_value(self):
        if self.discount_type == "percent" and not 0 < self.discount_value <= 100:
            raise ValueError("A percentage discount must be between 1 and 100.")
        if self.discount_type == "fixed" and self.discount_value <= 0:
            raise ValueError("A fixed discount must be more than zero.")
        if self.starts_at and self.expires_at and self.expires_at <= self.starts_at:
            raise ValueError("The coupon must end after it starts.")
        return self


class CampaignIn(BaseModel):
    subject: str = Field(min_length=3, max_length=160)
    body: str = Field(min_length=10, max_length=5000)


class CustomerUpdateIn(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[str] = Field(default=None, pattern="^(customer|moderator|admin|superadmin)$")


class ReturnUpdateIn(BaseModel):
    status: str = Field(pattern="^(approved|rejected|picked_up|refunded|completed)$")
    note: str = Field(default="", max_length=500)


class OrderStatusUpdateIn(BaseModel):
    status: str
    tracking_number: Optional[str] = None
    note: str = Field(default="", max_length=500)


class LoyaltyAdjustIn(BaseModel):
    points_delta: int
    description: str = Field(min_length=3, max_length=255)


class StockUpdateIn(BaseModel):
    quantity: int = Field(ge=0)
    low_stock_threshold: Optional[int] = Field(default=None, ge=0)
