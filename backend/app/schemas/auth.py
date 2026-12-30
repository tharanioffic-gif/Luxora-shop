from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    referral_code: Optional[str] = Field(default=None, max_length=24)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    date_of_birth: Optional[date] = None
    gender_preference: Optional[str] = Field(default=None, pattern="^(women|men|unisex|kids)?$")
    preferred_style: Optional[str] = Field(default=None, max_length=50)
    preferred_fit: Optional[str] = Field(default=None, pattern="^(slim|regular|relaxed|oversized)?$")
    preferred_colors: Optional[List[str]] = None
    preferred_occasions: Optional[List[str]] = None
    height_cm: Optional[str] = Field(default=None, pattern=r"^(\d{1,3}(\.\d)?)?$")
    weight_kg: Optional[str] = Field(default=None, pattern=r"^(\d{1,3}(\.\d)?)?$")
    chest_cm: Optional[str] = Field(default=None, pattern=r"^(\d{1,3}(\.\d)?)?$")
    waist_cm: Optional[str] = Field(default=None, pattern=r"^(\d{1,3}(\.\d)?)?$")
    hip_cm: Optional[str] = Field(default=None, pattern=r"^(\d{1,3}(\.\d)?)?$")
    bio: Optional[str] = Field(default=None, max_length=500)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountRequest(BaseModel):
    password: str = Field(max_length=128)


class AddressIn(BaseModel):
    label: str = Field(default="Home", max_length=40)
    recipient_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=20)
    line1: str = Field(min_length=3, max_length=255)
    line2: str = Field(default="", max_length=255)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    postal_code: str = Field(min_length=4, max_length=20)
    country: str = Field(default="India", max_length=80)
    is_default: bool = False


class AddressOut(AddressIn):
    id: str
    created_at: datetime

    model_config = {"from_attributes": True}


class UserSummary(BaseModel):
    id: str
    email: str
    full_name: str
    phone: Optional[str]
    role: str
    is_verified: bool
    is_active: bool
    referral_code: str
    tier: str = "Bronze"
    points_balance: int = 0
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserSummary
    dev_verification_token: Optional[str] = None
