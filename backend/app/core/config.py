from functools import lru_cache
from decimal import Decimal
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "LUXORA"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "dev-only-insecure-secret-change-me-in-production-luxora-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    FRONTEND_URL: str = "http://localhost:5173"
    PUBLIC_API_URL: str = "http://localhost:8000"
    BACKEND_CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    DATABASE_URL: str = "sqlite:///./luxora.db"

    CURRENCY: str = "INR"
    # Indian apparel GST (from 22 Sep 2025): lower slab up to the per-piece threshold, higher slab above.
    # A product can override this with its own gst_rate (e.g. jewellery).
    GST_SLAB_THRESHOLD: Decimal = Decimal("2500")
    GST_RATE_LOW: Decimal = Decimal("0.05")
    GST_RATE_HIGH: Decimal = Decimal("0.18")
    SELLER_GSTIN: str = ""
    SELLER_ADDRESS: str = ""
    FREE_SHIPPING_THRESHOLD: Decimal = Decimal("2999")
    STANDARD_SHIPPING_FEE: Decimal = Decimal("149")
    EXPRESS_SHIPPING_FEE: Decimal = Decimal("299")
    UNPAID_ORDER_TTL_MINUTES: int = 30
    RETURN_WINDOW_DAYS: int = 14
    COD_ENABLED: bool = True

    FIRST_ADMIN_EMAIL: str = "admin@luxora.fashion"
    FIRST_ADMIN_PASSWORD: str = "LuxoraAdmin@2026!"
    # Demo catalogue, customers and orders. Always off in production unless set explicitly.
    SEED_DEMO_DATA: bool | None = None
    RUN_BACKGROUND_JOBS: bool = True
    # Render puts a free service to sleep after 15 quiet minutes. On Render, which sets RENDER_EXTERNAL_URL
    # itself, the API calls its own public address every 10 minutes so that visitors never wait for it to wake.
    KEEP_AWAKE: bool = True
    RENDER_EXTERNAL_URL: str = ""

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""

    AI_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    GEMINI_MODEL: str = "gemini-3.8-flash"

    TRYON_PROVIDER: str = ""
    TRYON_API_KEY: str = ""
    TRYON_API_URL: str = ""

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "concierge@luxora.fashion"
    SMTP_FROM_NAME: str = "LUXORA Atelier"

    # Header your trusted reverse proxy sets to the real client IP (never set it without such a proxy).
    CLIENT_IP_HEADER: str = ""
    RATE_LIMIT_PER_MINUTE: int = 240
    AUTH_RATE_LIMIT_PER_MINUTE: int = 20

    MAX_UPLOAD_SIZE_MB: int = 8
    UPLOAD_DIR: str = "./uploads"
    # Never served publicly: customer try-on photos live here when Cloudinary is not configured.
    PRIVATE_UPLOAD_DIR: str = "./private_uploads"

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def seed_demo_data(self) -> bool:
        return (not self.is_production) if self.SEED_DEMO_DATA is None else self.SEED_DEMO_DATA

    def assert_safe_for_production(self) -> None:
        """Refuse to boot a production server on well-known development secrets."""
        if not self.is_production:
            return
        problems = []
        if len(self.SECRET_KEY) < 32 or "change" in self.SECRET_KEY.lower():
            problems.append("SECRET_KEY must be a unique random value of at least 32 characters")
        if self.FIRST_ADMIN_PASSWORD == type(self).model_fields["FIRST_ADMIN_PASSWORD"].default:
            problems.append("FIRST_ADMIN_PASSWORD must be changed from the published default")
        if self.DATABASE_URL.startswith("sqlite"):
            problems.append("DATABASE_URL must point at PostgreSQL")
        if self.razorpay_configured and not self.RAZORPAY_WEBHOOK_SECRET:
            problems.append("RAZORPAY_WEBHOOK_SECRET is required when Razorpay is enabled")
        if problems:
            raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.BACKEND_CORS_ORIGINS.split(",") if o.strip()]

    @property
    def razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET)

    @property
    def cloudinary_configured(self) -> bool:
        return bool(self.CLOUDINARY_CLOUD_NAME and self.CLOUDINARY_API_KEY and self.CLOUDINARY_API_SECRET)

    @property
    def ai_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY or self.OPENAI_API_KEY)

    @property
    def tryon_configured(self) -> bool:
        return bool(self.TRYON_API_KEY and (self.TRYON_PROVIDER == "fashn" or (self.TRYON_PROVIDER and self.TRYON_API_URL)))

    @property
    def email_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USER and self.SMTP_PASSWORD)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
