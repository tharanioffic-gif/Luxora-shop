import io

import pytest
from PIL import Image

from conftest import API, product
from app.api.routes import ai as ai_routes
from app.core.config import settings
from app.services import ai_stylist


def _ask(client, prompt, **kw):
    resp = client.post(f"{API}/ai/stylist/chat", json={"prompt": prompt, **kw})
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.fixture(autouse=True)
def _fresh_limits():
    from app.core.security import rate_limiter
    rate_limiter._hits.clear()


def test_office_outfit_under_2000_is_a_whole_outfit_in_budget(client):
    body = _ask(client, "Suggest a classy office outfit under ₹2000.")
    slots = {p["outfit_slot"] for p in body["recommended_products"]}
    assert body["occasion"] == "office" and {"top", "bottom"} <= slots or "dress" in slots
    assert body["outfit_total"] == sum(p["effective_price"] for p in body["recommended_products"]) <= 2000
    for p in body["recommended_products"]:
        assert client.get(f"{API}/catalog/products/{p['slug']}").status_code == 200


def test_birthday_and_matching_questions(client):
    assert _ask(client, "What should I wear for a birthday party?")["occasion"] == "party"
    assert {p["outfit_slot"] for p in _ask(client, "Which top matches these jeans?")["recommended_products"]} == {"top"}


def test_impossible_budget_is_admitted(client):
    body = _ask(client, "A wedding gown under ₹100")
    assert body["recommended_products"] == [] and "Nothing in stock" in body["reply"]


def test_unreleased_pieces_are_never_recommended(client):
    assert "Noir Evening Blazer" not in str(_ask(client, "a black evening blazer for a party"))


def test_llm_answers_are_checked_against_the_catalogue(client, monkeypatch):
    real = product(client, "LUX-DRS-002")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test")

    async def fake(message):
        return {"reply": "The midi dress.", "product_ids": ["made-up-id", real["id"]]}, "gemini"

    monkeypatch.setattr(ai_stylist, "_ask_llm", fake)
    body = _ask(client, "a dress for a party")
    assert body["provider"] == "gemini" and [p["id"] for p in body["recommended_products"]] == [real["id"]]

    async def broken(message):
        return None, "gemini"

    monkeypatch.setattr(ai_stylist, "_ask_llm", broken)
    body = _ask(client, "a dress for a party")
    assert body["provider"] == "catalog" and body["recommended_products"]


def test_size_advice_uses_the_products_own_chart(client):
    body = {"height_cm": 165, "weight_kg": 56, "preferred_fit": "regular", "chest_cm": 87, "waist_cm": 69, "hip_cm": 93}
    women = client.post(f"{API}/ai/size-recommend", json={**body, "product_id": product(client, "LUX-DRS-002")["id"]}).json()
    assert women["recommended_size"] == "S" and women["confidence"] == "High" and "not a guarantee" in women["disclaimer"]
    relaxed = client.post(f"{API}/ai/size-recommend", json={**body, "preferred_fit": "relaxed", "product_id": product(client, "LUX-DRS-002")["id"]}).json()
    assert relaxed["recommended_size"] == "M"
    kid = client.post(f"{API}/ai/size-recommend", json={"height_cm": 118, "weight_kg": 21, "preferred_fit": "regular", "product_id": product(client, "LUX-KID-022")["id"]}).json()
    assert kid["recommended_size"] == "6-7Y"
    assert client.post(f"{API}/ai/size-recommend", json={**body, "product_id": product(client, "LUX-ACC-016")["id"]}).status_code == 409


def test_quiz_outfit_and_share(client, shopper):
    quiz = shopper.post("/ai/quiz", json={
        "preferred_style": "Minimalist", "aesthetic": "Luxury", "preferred_colors": ["Ivory", "Black"],
        "occasions": ["office", "party"], "budget_range": "2500-6000", "preferred_fit": "regular"})
    assert quiz["recommended_products"] and "**" not in quiz["profile_summary"]
    top, bottom = product(client, "LUX-SHR-008"), product(client, "LUX-TRS-010")
    saved = shopper.post("/ai/outfits", 201, json={
        "name": "Monday <b>Edit</b>", "occasion": "office", "total_price": 1,
        "items": [{"product_id": p["id"], "variant_id": p["variants"][0]["id"]} for p in (top, bottom)]})
    shared = client.get(f"{API}/ai/outfits/share/{saved['share_token']}").json()
    assert shared["total_price"] == 790 + 890 and len(shared["pieces"]) == 2
    shopper.call("DELETE", f"/ai/outfits/{saved['id']}")
    assert client.get(f"{API}/ai/outfits/share/{saved['share_token']}").status_code == 404


def test_trending_outfits_are_wearable(client):
    looks = client.get(f"{API}/ai/outfits/trending").json()
    assert len(looks) == 3
    for look in looks:
        assert look["total"] == sum(p["effective_price"] for p in look["products"])


# ---------- Virtual try-on ----------
def _photo():
    buffer = io.BytesIO()
    exif = Image.Exif()
    exif[0x010E] = "SECRET-LOCATION"
    Image.new("RGB", (400, 600), "tan").save(buffer, "JPEG", exif=exif)
    return buffer.getvalue()


def test_tryon_without_provider_explains_setup_and_keeps_no_photo(client, shopper):
    assert client.get(f"{API}/ai/try-on/status").json()["configured"] is False
    shopper.post("/ai/try-on", 503, data={"product_id": product(client, "LUX-DRS-002")["id"]}, files={"photo": ("me.jpg", _photo(), "image/jpeg")})
    assert shopper.get("/ai/try-on/jobs") == []


def test_tryon_photo_is_private_and_deletable(client, shopper, new_shopper, monkeypatch):
    monkeypatch.setattr(settings, "TRYON_PROVIDER", "fashn")
    monkeypatch.setattr(settings, "TRYON_API_KEY", "k")
    base = {"provider": "fashn", "provider_job_id": "job1", "error_message": None}

    async def run(photo, garment, category):
        assert garment.startswith("http") and category == "one-pieces"
        return {**base, "status": "processing", "result_image_url": None}

    async def poll(job_id):
        return {**base, "status": "completed", "result_image_url": "https://cdn.example/look.png"}

    monkeypatch.setattr(ai_routes, "run_virtual_tryon", run)
    monkeypatch.setattr(ai_routes, "poll_virtual_tryon", poll)
    job = shopper.post("/ai/try-on", 201, data={"product_id": product(client, "LUX-DRS-002")["id"]}, files={"photo": ("me.jpg", _photo(), "image/jpeg")})
    assert job["status"] == "processing" and job["result_image_url"] is None
    shopper.post(f"/ai/try-on/jobs/{job['id']}/save", 409)

    photo = client.get(API + job["photo_path"], headers=shopper.headers)
    assert photo.status_code == 200 and b"SECRET-LOCATION" not in photo.content
    assert client.get(API + job["photo_path"]).status_code in (401, 403)
    new_shopper().get(job["photo_path"], 404)

    assert shopper.get(f"/ai/try-on/jobs/{job['id']}")["status"] == "completed"
    shopper.post(f"/ai/try-on/jobs/{job['id']}/save")
    shopper.call("DELETE", f"/ai/try-on/jobs/{job['id']}")
    shopper.get(job["photo_path"], 404)


def test_disguised_upload_is_refused(client, shopper, monkeypatch):
    monkeypatch.setattr(settings, "TRYON_PROVIDER", "fashn")
    monkeypatch.setattr(settings, "TRYON_API_KEY", "k")
    resp = client.post(f"{API}/ai/try-on", headers=shopper.headers, data={"product_id": product(client, "LUX-DRS-002")["id"]},
                       files={"photo": ("me.jpg", b"<script>alert(1)</script>", "image/jpeg")})
    assert resp.status_code in (400, 415, 422)
