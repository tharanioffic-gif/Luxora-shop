"""Virtual try-on providers. A preview is only ever an image a provider returned; nothing is simulated.

TRYON_PROVIDER=fashn   uses https://api.fashn.ai (submit, then poll).
Any other value        posts to TRYON_API_URL and expects {"output_url": ...} or {"id", "status_url"}.
"""
import base64
import logging
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.config import settings

logger = logging.getLogger("luxora.tryon")

FASHN_API = "https://api.fashn.ai/v1"
SETUP_MESSAGE = (
    "Virtual try-on is not switched on for this store yet. An administrator can enable it by setting "
    "TRYON_PROVIDER and TRYON_API_KEY on the server."
)


def _result(status: str, image: str | None = None, error: str | None = None, job_id: str | None = None) -> dict[str, Any]:
    return {
        "status": status,
        "provider": settings.TRYON_PROVIDER or "unconfigured",
        "result_image_url": image,
        "error_message": error,
        "provider_job_id": job_id,
    }


def _headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {settings.TRYON_API_KEY}"}


def _first_output(data: dict[str, Any]) -> str | None:
    output = data.get("output_url") or data.get("output")
    if isinstance(output, list):
        output = output[0] if output else None
    return output if isinstance(output, str) and output.startswith("https://") else None


async def run_virtual_tryon(photo: bytes, garment_image_url: str, category: str) -> dict[str, Any]:
    if not settings.tryon_configured:
        return _result("setup_required", error=SETUP_MESSAGE)
    # The photo travels inline, so it never needs a public URL.
    inputs = {
        "model_image": "data:image/jpeg;base64," + base64.b64encode(photo).decode(),
        "garment_image": garment_image_url,
        "category": category,
    }
    fashn = settings.TRYON_PROVIDER == "fashn"
    url = f"{settings.TRYON_API_URL or FASHN_API}/run" if fashn else settings.TRYON_API_URL
    body = {"model_name": "tryon-v1.6", "inputs": inputs} if fashn else inputs
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(url, headers=_headers(), json=body)
        if response.status_code >= 400:
            logger.error("Try-on provider returned HTTP %s", response.status_code)
            return _result("failed", error="The try-on service could not accept this request. Please try again later.")
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.error("Try-on request failed: %s", type(exc).__name__)
        return _result("failed", error="The try-on service could not be reached. Please try again later.")

    image = _first_output(data)
    if image:
        return _result("completed", image=image)
    job_id = data.get("id") if fashn else data.get("status_url")
    if not job_id:
        return _result("failed", error="The try-on service did not return a result.")
    return _result("processing", job_id=str(job_id))


async def poll_virtual_tryon(job_id: str) -> dict[str, Any]:
    if not settings.tryon_configured:
        return _result("processing", job_id=job_id)
    if settings.TRYON_PROVIDER == "fashn":
        url = f"{settings.TRYON_API_URL or FASHN_API}/status/{job_id}"
    else:
        url = job_id
        # Never send the API key to a host other than the provider's own.
        if urlparse(url).netloc != urlparse(settings.TRYON_API_URL).netloc:
            return _result("failed", error="The try-on service returned an unexpected status address.")
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.get(url, headers=_headers())
        response.raise_for_status()
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning("Try-on status check failed: %s", type(exc).__name__)
        return _result("processing", job_id=job_id)

    image = _first_output(data)
    if image:
        return _result("completed", image=image, job_id=job_id)
    if data.get("status") in ("failed", "error", "canceled"):
        return _result("failed", error="The try-on service could not use this photo. A clear, front-facing photo works best.", job_id=job_id)
    return _result("processing", job_id=job_id)
