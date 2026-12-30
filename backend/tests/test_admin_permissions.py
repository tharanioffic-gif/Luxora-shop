import csv
import io

import pytest

from conftest import API, login_headers, product, stock_of
from app.main import app

ADMIN_CALLS = [
    (method.upper(), path)
    for path, methods in app.openapi()["paths"].items() if path.startswith(f"{API}/admin/")
    for method in methods
]


@pytest.fixture(scope="module")
def customer(client):
    return login_headers(client, "sana@luxora.fashion", "LuxoraClient@2026")


@pytest.mark.parametrize("method,path", ADMIN_CALLS)
def test_every_admin_route_refuses_visitors_and_customers(client, customer, method, path):
    url = path.replace("{report}", "orders").replace("{", "").replace("}", "")
    assert client.request(method, url).status_code in (401, 403)
    assert client.request(method, url, headers=customer).status_code == 403


def test_customer_cannot_use_the_admin_login(client):
    resp = client.post(f"{API}/auth/admin/login", json={"email": "ananya@luxora.fashion", "password": "LuxoraClient@2026"})
    assert resp.status_code == 403


def test_overview_matches_the_orders(client, admin, db):
    from sqlalchemy import func
    from app.models.commerce import Order
    from app.services.order_service import SOLD_STATUSES
    metrics = client.get(f"{API}/admin/overview", headers=admin).json()["metrics"]
    revenue = db.query(func.sum(Order.total_amount)).filter(Order.status.in_(SOLD_STATUSES)).scalar()
    assert metrics["total_revenue"] == pytest.approx(float(revenue)) and metrics["total_orders"] == db.query(Order).count()


@pytest.mark.parametrize("period", ["daily", "weekly", "monthly", "annual"])
def test_analytics_periods(client, admin, period):
    data = client.get(f"{API}/admin/analytics?period={period}", headers=admin).json()
    assert data["sales"] and data["categories"] and data["inventory"]
    assert "repeat_purchase_rate" in data["customers"]


@pytest.mark.parametrize("report", ["orders", "sales", "products", "categories", "coupons", "inventory", "customers"])
def test_csv_exports(client, admin, report):
    resp = client.get(f"{API}/admin/reports/{report}.csv", headers=admin)
    assert resp.status_code == 200 and "attachment" in resp.headers["content-disposition"]
    assert list(csv.DictReader(io.StringIO(resp.text.lstrip("\ufeff"))))


def test_csv_cannot_carry_formulas():
    from app.api.routes.admin import _csv_cell
    assert _csv_cell("=HYPERLINK(1)") == "'=HYPERLINK(1)" and _csv_cell(-5) == -5


def _payload(client, **changes):
    p = product(client, "LUX-SHR-008")
    fields = ("category_id", "collection_id", "size_chart_id", "gender", "price", "discount_price", "description", "outfit_slot", "occasions", "style_tags")
    return {**{f: p[f] for f in fields}, "sku": "LUX-NEW-1", "name": "Test Linen Shirt", "images": [{"url": "/images/poplin-shirt.jpg"}],
            "variants": [{"size": "S", "color": "Ivory", "quantity": 0}, {"size": "M", "color": "Ivory", "quantity": 4}], **changes}


def test_product_lifecycle_with_alerts(client, admin, shopper):
    created = client.post(f"{API}/admin/products", headers=admin, json=_payload(client))
    assert created.status_code == 201, created.text
    p = created.json()
    assert p["slug"] == "test-linen-shirt" and p["total_stock"] == 4
    assert client.post(f"{API}/admin/products", headers=admin, json=_payload(client)).status_code == 409
    assert client.post(f"{API}/admin/products", headers=admin, json=_payload(client, sku="X-1", discount_price=99999)).status_code == 422

    assert client.post(f"{API}/wishlist", headers=shopper.headers, json={"product_id": p["id"]}).status_code in (200, 201)
    small, medium = sorted(p["variants"], key=lambda v: v["size"], reverse=True)
    edited = client.put(f"{API}/admin/products/{p['id']}", headers=admin, json=_payload(client, discount_price=500, variants=[
        {"id": small["id"], "size": "S", "color": "Ivory", "quantity": 7}]))
    assert edited.status_code == 200, edited.text
    assert stock_of(small["id"]) == 7
    assert [v["size"] for v in client.get(f"{API}/catalog/products/{p['slug']}").json()["product"]["variants"]] == ["S"]
    assert any(p["name"] in n["title"] + n["message"] for n in shopper.get("/notifications")["items"])

    # Adding the removed size back revives the same variant.
    back = client.put(f"{API}/admin/products/{p['id']}", headers=admin, json=_payload(client, variants=[
        {"id": small["id"], "size": "S", "color": "Ivory", "quantity": 7}, {"size": "M", "color": "Ivory", "quantity": 2}]))
    assert back.status_code == 200, back.text
    assert medium["id"] in {v["id"] for v in back.json()["variants"]}

    client.delete(f"{API}/admin/products/{p['id']}", headers=admin)
    assert client.get(f"{API}/catalog/products/{p['slug']}").status_code == 404


def test_taxonomy_management(client, admin):
    category = client.post(f"{API}/admin/categories", headers=admin, json={"name": "Swim & Resort"}).json()
    assert category["slug"] == "swim-resort"
    assert client.post(f"{API}/admin/categories", headers=admin, json={"name": "swim & resort"}).status_code == 409
    assert client.put(f"{API}/admin/categories/{category['id']}", headers=admin, json={"name": "Resort"}).json()["name"] == "Resort"
    assert client.delete(f"{API}/admin/categories/{category['id']}", headers=admin).status_code == 200
    used = next(c for c in client.get(f"{API}/admin/categories", headers=admin).json() if c["product_count"])
    assert client.delete(f"{API}/admin/categories/{used['id']}", headers=admin).status_code == 409
    drop = client.post(f"{API}/admin/collections", headers=admin, json={"name": "Summer Drop", "launch_at": "2030-01-01T10:00:00+05:30", "early_access_tier": "Gold"})
    assert drop.status_code == 201 and drop.json()["launch_at"].startswith("2030-01-01T04:30")
    chart = {"name": "Tiny", "category_type": "tops", "measurements": [{"size": "S", "chest": [90, 80], "waist": [1, 2], "hip": [1, 2], "height": [1, 2], "weight": [1, 2]}]}
    assert client.post(f"{API}/admin/size-charts", headers=admin, json=chart).status_code == 422


def test_coupons(client, admin, shopper):
    body = {"code": "welcome10", "description": "10% off", "discount_type": "percent", "discount_value": 10, "min_order_amount": 0, "per_user_limit": 1}
    coupon = client.post(f"{API}/admin/coupons", headers=admin, json=body)
    assert coupon.status_code == 201, coupon.text
    shopper.add("LUX-SHR-008")
    assert shopper.post("/cart/coupon", json={"code": "WELCOME10"})["discount_amount"] == 79
    client.put(f"{API}/admin/coupons/{coupon.json()['id']}", headers=admin, json={**body, "is_active": False})
    shopper.post("/cart/coupon", 400, json={"code": "WELCOME10"})
    assert client.post(f"{API}/admin/coupons", headers=admin, json={**body, "code": "BIG", "discount_value": 150}).status_code == 422


def test_customer_access_and_roles(client, admin, shopper, new_shopper):
    url = f"{API}/admin/customers/{shopper.id}"
    assert client.put(url, headers=admin, json={"role": "moderator"}).status_code == 200
    moderator = login_headers(client, shopper.email, shopper.password)
    assert client.get(f"{API}/admin/moderation/queue", headers=moderator).status_code == 200
    assert client.get(f"{API}/admin/orders", headers=moderator).status_code == 403
    client.put(url, headers=admin, json={"is_active": False})
    assert client.post(f"{API}/auth/login", json={"email": shopper.email, "password": shopper.password}).status_code in (401, 403)
    assert client.get(f"{API}/users/profile", headers=moderator).status_code in (401, 403)

    # An ordinary administrator cannot promote anyone, themselves included.
    second = new_shopper()
    client.put(f"{API}/admin/customers/{second.id}", headers=admin, json={"role": "admin"})
    plain = login_headers(client, second.email, second.password, admin=True)
    assert client.put(f"{API}/admin/customers/{new_shopper().id}", headers=plain, json={"role": "admin"}).status_code == 403
    assert client.put(f"{API}/admin/customers/{second.id}", headers=plain, json={"role": "superadmin"}).status_code in (400, 422)


def test_campaign_needs_email_setup(client, admin):
    resp = client.post(f"{API}/admin/newsletter/campaigns", headers=admin, json={"subject": "Winter edit", "body": "The new pieces are here."})
    assert resp.status_code == 503


def test_audit_log_records_the_work(client, admin):
    actions = {e["action"] for e in client.get(f"{API}/admin/audit-logs", headers=admin).json()}
    assert {"create_product", "create_coupon", "update_customer"} <= actions
