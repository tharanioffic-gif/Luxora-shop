import io

from PIL import Image

from conftest import API, product


def _png():
    buffer = io.BytesIO()
    Image.new("RGB", (300, 300), "beige").save(buffer, "PNG")
    return buffer.getvalue()


def _post(shopper):
    image = shopper.post("/community/upload-image", files={"photo": ("look.png", _png(), "image/png")})["url"]
    return shopper.post("/community/posts", 201, json={"caption": "My <i>office</i> look & more", "image_url": image, "style_tag": "Minimalist", "occasion": "Office"})


def _feed(client, headers=None, query=""):
    return client.get(f"{API}/community/posts{query}", headers=headers or {}).json()


def test_post_like_save_comment_report_and_moderate(client, admin, shopper, new_shopper):
    post_id = _post(shopper)["id"]
    fan = new_shopper()
    for _ in range(2):  # liking twice removes the like
        fan.post(f"/community/posts/{post_id}/like")
    fan.post(f"/community/posts/{post_id}/like")
    fan.post(f"/community/posts/{post_id}/save")
    resp = client.post(f"{API}/community/posts/{post_id}/comments", headers=fan.headers, json={"body": "Love this & that"})
    assert resp.status_code in (200, 201)
    shown = next(p for p in _feed(client) if p["id"] == post_id)
    assert shown["likes_count"] == 1 and shown["comments_count"] == 1
    # Stored exactly as typed. React escapes it on display, so escaping here would show "&amp;" to readers.
    assert shown["caption"] == "My <i>office</i> look & more" and shown["comments"][0]["body"] == "Love this & that"
    assert [p["id"] for p in _feed(client, fan.headers, "?saved=true")] == [post_id]

    resp = client.post(f"{API}/community/posts/{post_id}/report", headers=fan.headers, json={"reason": "Spam"})
    assert resp.status_code in (200, 201), resp.text
    queue = client.get(f"{API}/admin/moderation/queue", headers=admin).json()
    assert next(p for p in queue["posts"] if p["id"] == post_id)["reports"][0]["reason"] == "Spam"
    comment = next(c for c in queue["comments"] if c["body"] == "Love this & that")
    client.put(f"{API}/admin/moderation/comments/{comment['id']}?approved=false", headers=admin)
    hidden = next(p for p in _feed(client) if p["id"] == post_id)
    assert hidden["comments"] == [] and hidden["comments_count"] == 0
    client.put(f"{API}/admin/moderation/posts/{post_id}?approved=false", headers=admin)
    assert post_id not in [p["id"] for p in _feed(client)]


def test_posts_need_an_uploaded_image_and_an_owner(client, shopper, new_shopper):
    body = {"caption": "Look at this", "image_url": "https://evil.example/track.gif", "style_tag": "Chic", "occasion": "Party"}
    assert client.post(f"{API}/community/posts", headers=shopper.headers, json=body).status_code in (400, 422)
    post_id = _post(shopper)["id"]
    assert client.delete(f"{API}/community/posts/{post_id}", headers=new_shopper().headers).status_code in (403, 404)
    assert client.delete(f"{API}/community/posts/{post_id}", headers=shopper.headers).status_code == 200


def test_only_people_who_received_it_can_review(client, admin, shopper):
    p = product(client, "LUX-ACC-018")
    review = {"rating": 2, "title": "Loose hinge", "body": "The left hinge arrived loose."}
    url = f"/reviews/product/{p['id']}"
    assert shopper.get(f"{url}/eligibility")["can_review"] is False
    shopper.post(url, 403, json=review)
    shopper.add("LUX-ACC-018")
    order = shopper.checkout()["order"]
    shopper.post(url, 403, json=review)  # bought, not yet received
    for status in ("shipped", "delivered"):
        client.put(f"{API}/admin/orders/{order['id']}/status", headers=admin, json={"status": status})
    assert shopper.get(f"{url}/eligibility")["can_review"] is True
    shopper.post(url, 201, json=review)
    after = product(client, "LUX-ACC-018")
    assert after["review_count"] == p["review_count"] + 1
    mine = next(r for r in client.get(API + url).json() if r["title"] == "Loose hinge")
    assert mine["is_verified_purchase"] is True
    client.put(f"{API}/admin/moderation/reviews/{mine['id']}?approved=false", headers=admin)
    assert product(client, "LUX-ACC-018")["review_count"] == p["review_count"]


def test_referral_pays_out_once_after_delivery(client, admin, shopper, new_shopper):
    code = shopper.get("/users/profile")["referral_code"]
    friend = new_shopper(referral_code=code)
    before = shopper.get("/loyalty")["points_balance"]
    for _ in range(2):
        friend.add("LUX-SHR-008")
        order = friend.checkout()["order"]
        assert shopper.get("/loyalty")["points_balance"] in (before, before + 250)
        for status in ("shipped", "delivered"):
            client.put(f"{API}/admin/orders/{order['id']}/status", headers=admin, json={"status": status})
    assert shopper.get("/loyalty")["points_balance"] == before + 250


def test_password_change_signs_out_other_sessions(client, shopper):
    refresh = shopper.registration["refresh_token"]
    shopper.post("/auth/change-password", 400, json={"current_password": "wrong", "new_password": "AnotherStrong!9"})
    shopper.post("/auth/change-password", json={"current_password": shopper.password, "new_password": "AnotherStrong!9"})
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_refresh_token_works_once(client, shopper):
    refresh = shopper.registration["refresh_token"]
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": refresh}).status_code == 200
    assert client.post(f"{API}/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_account_deletion_erases_personal_data(client, shopper, db):
    from app.models.commerce import Order
    from app.models.user import User
    shopper.add("LUX-SHR-008")
    order = shopper.checkout()["order"]
    shopper.post("/users/delete-account", 409, json={"password": shopper.password})
    shopper.post(f"/orders/{order['id']}/cancel", json={"reason": "Changed my mind"})
    shopper.post("/users/delete-account", json={"password": shopper.password})
    user = db.get(User, shopper.id)
    assert shopper.email not in user.email and user.full_name == "Deleted customer"
    assert db.get(Order, order["id"]).shipping_address["phone"] == ""
    assert client.get(f"{API}/users/profile", headers=shopper.headers).status_code in (401, 403)


def test_production_refuses_unsafe_settings():
    import pytest
    from app.core.config import Settings
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        Settings(ENVIRONMENT="production").assert_safe_for_production()
    Settings(ENVIRONMENT="production", SECRET_KEY="k" * 48, FIRST_ADMIN_PASSWORD="Another-Pass-9", DATABASE_URL="postgresql://x/y").assert_safe_for_production()
