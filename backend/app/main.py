import asyncio
from contextlib import asynccontextmanager
import logging
from pathlib import Path
import time

from alembic import command
from alembic.config import Config
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api.router import api_router
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.logging import configure_logging
from app.core.security import client_ip, ensure_upload_dir, rate_limiter
import app.models  # noqa: F401
from app.seed import seed_database
from app.services.jobs import keep_awake_loop, maintenance_loop, note_request

configure_logging()
logger = logging.getLogger("luxora.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.assert_safe_for_production()
    ensure_upload_dir()
    if not settings.is_production:
        # In production these run once, before the server starts (see Dockerfile), so that several
        # workers never race to migrate the same database.
        backend_dir = Path(__file__).resolve().parents[1]
        alembic_config = Config(str(backend_dir / "alembic.ini"), attributes={"embedded": True})
        alembic_config.set_main_option("script_location", str(backend_dir / "alembic"))
        command.upgrade(alembic_config, "head")
        with SessionLocal() as db:
            seed_database(db)
    jobs = []
    if settings.RUN_BACKGROUND_JOBS:
        jobs.append(asyncio.create_task(maintenance_loop()))
        if settings.KEEP_AWAKE and settings.RENDER_EXTERNAL_URL:
            jobs.append(asyncio.create_task(keep_awake_loop(settings.RENDER_EXTERNAL_URL)))
    yield
    for job in jobs:
        job.cancel()


app = FastAPI(
    title="LUXORA — Premium Fashion & AI Styling API",
    version="1.0.0",
    description="Production-ready REST API powering the LUXORA luxury fashion e-commerce platform.",
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None,
    openapi_url=None if settings.is_production else "/openapi.json",
)

@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    start = time.monotonic()
    if request.url.path.startswith("/api/"):
        note_request()
    # Razorpay sends webhooks in bursts from few addresses; they are authenticated by signature instead.
    if request.url.path.startswith("/api/") and not request.url.path.endswith("/razorpay/webhook"):
        try:
            rate_limiter.check(f"global:{client_ip(request)}", settings.RATE_LIMIT_PER_MINUTE, 60)
        except HTTPException as exc:
            return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Process-Time-Ms"] = f"{(time.monotonic() - start) * 1000:.1f}"
    return response


# Added last so it is outermost: rate-limit responses need CORS headers too.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "An unexpected server error occurred. Please try again."})


upload_dir = ensure_upload_dir()
app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")

app.include_router(api_router)


@app.get("/ping", tags=["Health"])
def ping():
    """Is the process up? Unlike /health this never wakes the database, so it is the one to call on a timer."""
    return {"status": "ok"}


@app.get("/health", tags=["Health"])
def health_check(response: Response):
    db_ok = True
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
        response.status_code = 503
    return {
        "status": "healthy" if db_ok else "degraded",
        "service": "LUXORA API",
        "version": "1.0.0",
        "database": "connected" if db_ok else "disconnected",
        "integrations": {
            "razorpay": settings.razorpay_configured,
            "cloudinary": settings.cloudinary_configured,
            "ai_stylist_llm": settings.ai_configured,
            "virtual_tryon": settings.tryon_configured,
            "email_smtp": settings.email_configured,
        },
    }
