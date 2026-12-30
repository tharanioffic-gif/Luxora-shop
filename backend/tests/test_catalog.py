from conftest import API, product
from app.models.catalog import Product


def _items(client, query):
    return client.get(f"{API}/catalog/products?page_size=60&{query}").json()["items"]


def test_categories_and_listing(client):
    assert {c["slug"] for c in client.get(f"{API}/catalog/categories").json()} >= {"dresses", "jeans", "ethnic-wear", "kids"}
    page = client.get(f"{API}/catalog/products?page_size=5&page=2").json()
    assert page["total"] >= 20 and len(page["items"]) == 5 and page["pages"] == -(-page["total"] // 5)


def test_filters_and_sorting(client):
    prices = [i["effective_price"] for i in _items(client, "gender=women&sort=price_asc")]
    assert prices and prices == sorted(prices)
    assert all(1000 <= i["effective_price"] <= 4000 for i in _items(client, "min_price=1000&max_price=4000"))
    assert all(i["discount_price"] for i in _items(client, "category=sale"))
    assert {i["collection_name"] for i in _items(client, "collection=solstice-evening")} == {"Solstice Evening"}
    # A single variant has to match both, not one variant each.
    for item in _items(client, "size=M&color=Black&in_stock=true"):
        assert any(v["size"] == "M" and v["color"] == "Black" and v["available_stock"] for v in item["variants"])


def test_search_matches_words_in_any_order(client):
    assert any("Midi Dress" in i["name"] for i in _items(client, "q=dress noir"))
    assert _items(client, "q=zzzznothing") == []


def test_detail_suggests_a_wearable_look(client):
    detail = client.get(f"{API}/catalog/products/satin-lace-trim-camisole").json()
    assert {p["outfit_slot"] for p in detail["complete_the_look"]} == {"bottom", "jacket", "accessory"}
    assert all(p["gender"] in ("women", "unisex") for p in detail["complete_the_look"])
    assert client.get(f"{API}/catalog/products/nope").status_code == 404


def test_offers_are_true(client):
    offers = client.get(f"{API}/catalog/offers").json()
    assert offers["max_discount_percent"] == max(i["discount_percent"] for i in _items(client, "category=sale"))
    assert offers["coupon"]["code"] == "LUXORA15"


def test_demo_figures_come_from_rows(client, db):
    from app.models.engagement import Review
    p = product(client, "LUX-JKT-003")
    ratings = [r.rating for r in db.query(Review).filter(Review.product_id == p["id"], Review.is_approved.is_(True))]
    assert p["review_count"] == len(ratings)


def test_drop_has_a_real_launch_date(client):
    drops = client.get(f"{API}/collections?exclusive_only=true").json()
    upcoming = [d for d in drops if not d["is_live"]]
    assert upcoming and upcoming[0]["launch_at"] and upcoming[0]["product_count"] == 2
    assert client.post(f"{API}/collections/notify-me", json={"email": "fan@luxora-test.com", "collection_id": upcoming[0]["id"]}).status_code == 201


def test_newsletter_subscribe_and_unsubscribe(client, db):
    from app.models.community import NewsletterSubscription
    assert client.post(f"{API}/newsletter/subscribe", json={"email": "reader@luxora-test.com"}).status_code in (200, 201)
    row = db.query(NewsletterSubscription).filter_by(email="reader@luxora-test.com").one()
    assert client.post(f"{API}/newsletter/unsubscribe?token={row.unsubscribe_token}").status_code == 200
    db.refresh(row)
    assert row.is_active is False


def test_extra_demo_products_are_added_once_and_only_to_a_demo_shop(client, db):
    from app import seed
    from app.demo_catalogue import rows

    skus = [f"LUX-{row[0]}" for row in rows()]
    assert len(set(skus)) == 76
    assert db.query(Product).filter(Product.sku.in_(skus)).count() == 76
    assert seed.seed_extra_catalogue(db) == 0  # a restart adds nothing

    try:
        for product in db.query(Product).filter(Product.sku.in_(skus)):
            db.delete(product)
        db.flush()
        first = db.query(Product).filter(Product.sku == "LUX-DRS-001").one()
        first.sku = "REAL-SHOP-1"
        db.flush()
        assert seed.seed_extra_catalogue(db) == 0  # no demo products, so this is a real shop
        first.sku = "LUX-DRS-001"
        db.flush()
        assert seed.seed_extra_catalogue(db) == 76
    finally:
        db.rollback()
