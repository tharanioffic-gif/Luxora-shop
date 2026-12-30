from typing import Optional
from pydantic import BaseModel, Field


class CartItemAdd(BaseModel):
    product_id: str
    variant_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=20)


class ApplyCouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=40)


class CartBulkAdd(BaseModel):
    items: list[CartItemAdd] = Field(min_length=1, max_length=8)


class WishlistAddIn(BaseModel):
    product_id: str
    variant_id: Optional[str] = None
    notify_on_restock: bool = True


class CheckoutIn(BaseModel):
    address_id: str
    delivery_option: str = Field(default="standard", pattern="^(standard|express)$")
    payment_method: str = Field(default="razorpay", pattern="^(razorpay|cod)$")
    coupon_code: Optional[str] = None
    redeem_points: int = Field(default=0, ge=0)
    notes: str = Field(default="", max_length=500)


class QuoteIn(BaseModel):
    delivery_option: str = Field(default="standard", pattern="^(standard|express)$")
    redeem_points: int = Field(default=0, ge=0)


class VerifyRazorpayIn(BaseModel):
    order_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class CancelOrderIn(BaseModel):
    reason: str = Field(default="Changed my mind", max_length=400)


class ReturnRequestIn(BaseModel):
    request_type: str = Field(default="return", pattern="^(return|exchange)$")
    reason: str = Field(min_length=3, max_length=120)
    details: str = Field(default="", max_length=1000)
    item_id: Optional[str] = None
    variant_id: Optional[str] = None
