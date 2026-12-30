from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
import hashlib
import io
import os
from pathlib import Path
import secrets
import time
from typing import Optional
import uuid

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from PIL import Image, ImageOps, UnidentifiedImageError
from fastapi import HTTPException, Request, UploadFile, status
from fastapi.security import HTTPBearer
from jose import JWTError, jwt

from app.core.config import settings

ph = PasswordHasher()
bearer_scheme = HTTPBearer(auto_error=False)

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_VIDEO_EXTENSIONS = {".mp4", ".webm"}
ALLOWED_IMAGE_MIME = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_VIDEO_MIME = {"video/mp4", "video/webm"}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes; everything we store is UTC."""
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def new_id() -> str:
    return str(uuid.uuid4())


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return ph.verify(hashed_password, plain_password)
    except (VerificationError, InvalidHashError):
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_secure_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def create_access_token(user_id: str, role: str, email: str) -> str:
    expire = utcnow() + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": user_id,
        "role": role,
        "email": email,
        "type": "access",
        "exp": expire,
        "iat": utcnow(),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    expire = utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    payload = {
        "sub": user_id,
        "type": "refresh",
        "jti": new_id(),
        "exp": expire,
        "iat": utcnow(),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )


def sanitize_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    # Text is stored as typed and escaped where it is rendered (React, emails, invoices).
    # Escaping here as well would show customers "&amp;" in their own names.
    return "".join(ch for ch in value if ch >= " " or ch in "\n\r\t").strip()


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        if len(self._hits) > 10_000:
            for stale in [k for k, hits in self._hits.items() if not hits or hits[-1] < now - 300]:
                del self._hits[stale]
        q = self._hits[key]
        cutoff = now - window_seconds
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a moment and try again.",
            )
        q.append(now)


rate_limiter = SlidingWindowRateLimiter()


def client_ip(request: Request) -> str:
    if settings.CLIENT_IP_HEADER:
        forwarded = request.headers.get(settings.CLIENT_IP_HEADER)
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def check_auth_rate_limit(request: Request) -> None:
    ip = client_ip(request)
    rate_limiter.check(f"auth:{ip}", settings.AUTH_RATE_LIMIT_PER_MINUTE, 60)


def _reencode_image(content: bytes) -> tuple[bytes, str]:
    """Decode and re-save: proves it is an image and drops EXIF, including GPS location."""
    try:
        with Image.open(io.BytesIO(content)) as img:
            if img.width * img.height > 40_000_000:
                raise HTTPException(status_code=400, detail="Image dimensions are too large.")
            img = ImageOps.exif_transpose(img).convert("RGB")
            img.thumbnail((2400, 2400))
            out = io.BytesIO()
            img.save(out, "JPEG", quality=88, optimize=True)
            return out.getvalue(), ".jpg"
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(status_code=400, detail="This image could not be read.")


async def validate_upload_file(file: UploadFile, allow_video: bool = False) -> tuple[bytes, str, str]:
    filename = file.filename or "upload"
    ext = Path(filename).suffix.lower()
    allowed_exts = ALLOWED_IMAGE_EXTENSIONS | (ALLOWED_VIDEO_EXTENSIONS if allow_video else set())
    allowed_mimes = ALLOWED_IMAGE_MIME | (ALLOWED_VIDEO_MIME if allow_video else set())

    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_exts))}",
        )
    if file.content_type and file.content_type.lower() not in allowed_mimes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported MIME type '{file.content_type}'.",
        )

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    # Magic byte check to block spoofed extensions
    if ext in ALLOWED_IMAGE_EXTENSIONS:
        is_jpg = content.startswith(b"\xff\xd8\xff")
        is_png = content.startswith(b"\x89PNG\r\n\x1a\n")
        is_webp = len(content) > 12 and content[0:4] == b"RIFF" and content[8:12] == b"WEBP"
        if not (is_jpg or is_png or is_webp):
            raise HTTPException(status_code=400, detail="File contents do not match a valid image format.")
        content, ext = _reencode_image(content)
    elif not (content[4:8] == b"ftyp" or content.startswith(b"\x1a\x45\xdf\xa3")):
        raise HTTPException(status_code=400, detail="File contents do not match a valid video format.")

    media_type = "video" if ext in ALLOWED_VIDEO_EXTENSIONS else "image"
    return content, ext, media_type


def safe_local_path(relative_path: str, private: bool = False) -> Path:
    base = Path(settings.PRIVATE_UPLOAD_DIR if private else settings.UPLOAD_DIR).resolve()
    target = (base / relative_path.lstrip("/\\")).resolve()
    if not target.is_relative_to(base):
        raise HTTPException(status_code=400, detail="Invalid file path")
    return target


def ensure_upload_dir() -> Path:
    base = Path(settings.UPLOAD_DIR).resolve()
    os.makedirs(base, exist_ok=True)
    return base
