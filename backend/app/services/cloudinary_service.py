import logging
from pathlib import Path
from typing import Tuple

import cloudinary
import cloudinary.uploader
import cloudinary.utils

from app.core.config import settings
from app.core.security import new_id, safe_local_path

logger = logging.getLogger("luxora.storage")


def _configure_cloudinary() -> None:
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


def upload_media(content: bytes, ext: str, folder: str = "luxora", resource_type: str = "image", private: bool = False) -> Tuple[str, str]:
    """
    Uploads validated media bytes to Cloudinary when configured, otherwise to local disk.
    Returns (public_url, storage_key). Private media has no public URL: use private_media().
    """
    safe_folder = "".join(ch for ch in folder if ch.isalnum() or ch in "-_/")
    if settings.cloudinary_configured:
        try:
            _configure_cloudinary()
            res = cloudinary.uploader.upload(
                content,
                folder=safe_folder,
                resource_type=resource_type,
                unique_filename=True,
                type="authenticated" if private else "upload",
            )
            if private:
                return "", f"authenticated:{res['public_id']}"
            return res["secure_url"], res["public_id"]
        except Exception as exc:
            logger.error("Cloudinary upload failed: %s", type(exc).__name__)
            raise RuntimeError("Cloud media storage error. Please try again.")

    filename = f"{new_id()}{ext}"
    rel = f"{safe_folder}/{filename}"
    target = safe_local_path(rel, private=private)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    if private:
        return "", f"private:{rel}"
    return f"/uploads/{rel}", f"local:{rel}"


def is_uploaded_image(url: str, folder: str) -> bool:
    """True only for images this server stored itself, in the expected folder."""
    if url.startswith(f"/uploads/{folder}/"):
        try:
            return safe_local_path(url[len("/uploads/"):]).is_file()
        except Exception:
            return False
    return settings.cloudinary_configured and url.startswith(f"https://res.cloudinary.com/{settings.CLOUDINARY_CLOUD_NAME}/") and f"/{folder}/" in url


def private_media(storage_key: str) -> Path | str | None:
    """A local path or a signed Cloudinary URL, for a caller that has already checked ownership."""
    if storage_key.startswith("private:"):
        path = safe_local_path(storage_key[len("private:"):], private=True)
        return path if path.is_file() else None
    if storage_key.startswith("authenticated:") and settings.cloudinary_configured:
        _configure_cloudinary()
        url, _ = cloudinary.utils.cloudinary_url(storage_key[len("authenticated:"):], type="authenticated", sign_url=True, secure=True)
        return url
    return None


def delete_media(storage_key: str, resource_type: str = "image") -> bool:
    if not storage_key:
        return False
    if storage_key.startswith(("local:", "private:")):
        scheme, rel = storage_key.split(":", 1)
        try:
            target: Path = safe_local_path(rel, private=scheme == "private")
            if target.exists() and target.is_file():
                target.unlink()
                return True
        except Exception as exc:
            logger.warning("Failed deleting local media: %s", type(exc).__name__)
        return False
    if settings.cloudinary_configured:
        try:
            _configure_cloudinary()
            private = storage_key.startswith("authenticated:")
            result = cloudinary.uploader.destroy(
                storage_key.removeprefix("authenticated:"),
                resource_type=resource_type,
                type="authenticated" if private else "upload",
                invalidate=True,
            )
            return result.get("result") in ("ok", "not found")
        except Exception as exc:
            logger.warning("Failed deleting Cloudinary media: %s", type(exc).__name__)
    return False
