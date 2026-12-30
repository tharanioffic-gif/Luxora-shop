from typing import List, Optional
from pydantic import BaseModel, Field


class StylistChatIn(BaseModel):
    prompt: str = Field(min_length=2, max_length=1000)
    occasion: Optional[str] = Field(default=None, pattern="^(casual|office|party|wedding|vacation)$")
    history: List[dict[str, str]] = Field(default=[], max_length=10)


class SizeRecommendIn(BaseModel):
    product_id: Optional[str] = None
    category_type: str = "tops"
    height_cm: float = Field(gt=70, lt=240)
    weight_kg: float = Field(gt=8, lt=250)
    preferred_fit: str = Field(default="regular", pattern="^(slim|regular|relaxed|oversized)$")
    chest_cm: Optional[float] = Field(default=None, gt=35, lt=200)
    waist_cm: Optional[float] = Field(default=None, gt=35, lt=200)
    hip_cm: Optional[float] = Field(default=None, gt=35, lt=210)


class QuizSubmitIn(BaseModel):
    preferred_style: str = Field(max_length=50)
    aesthetic: str = Field(max_length=50)
    preferred_colors: List[str] = Field(default=[], max_length=12)
    occasions: List[str] = Field(default=[], max_length=8)
    budget_range: str = Field(pattern="^(under-2500|2500-6000|6000-15000|luxury-unlimited)$")
    preferred_fit: str = Field(default="regular", pattern="^(slim|regular|relaxed|oversized)$")


class OutfitItemIn(BaseModel):
    product_id: str
    variant_id: Optional[str] = None


class SaveOutfitIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    occasion: str = "casual"
    items: List[OutfitItemIn] = Field(min_length=1, max_length=8)
    is_public: bool = True
