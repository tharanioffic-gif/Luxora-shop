from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

import pytest

from conftest import API, product, set_quantity, stock_of
from app.core.database import SessionLocal, engine
from app.core.security import utcnow
from app.models.commerce import Order, Payment
from app.services import razorpay_service
from app.services.loyalty_service import apply_reward_transaction
from app.services.order_service import expire_unpaid_orders


# ---------- Bag and pricing ----------
def test_bag_totals_use_gst_slabs_and_shipping(shopper):
    bag = shopper.add("LUX-SHR-008")  # ₹790: 5% slab, below free shipping
    assert bag["subtotal"] == 790 and bag["tax_amount"] == 39.5 and bag["shipping_amount"] == 149 and bag["total"] == 978.5
    assert bag["amount_to_free_shipping"] == 2999 - 790
    bag = shopper.add("LUX-DRS-002")  # ₹6,990: 18% slab, unlocks free shipping
    assert bag["tax_amount"] == round(39.5 + 6990 * 0.18, 2)
    assert bag["shipping_amount"] == 0 and bag["free_shipping_eligible"]


def test_discount_can_move_a_piece_into_the_lower_slab(shopper):
    shopper.add("LUX-JNS-013")  # ₹3,290 at 18%
    bag = shopper.post("/cart/coupon", json={"code": "luxora15"})
    assert bag["discount_amount"] == 493.5
    assert bag["items"][0]["gst_rate"] == 0.18  # ₹2,796.50 net is still above ₹2,500
    bag = shopper.add("LUX-JNS-013", 1)
    assert bag["item_count"] == 2


def test_jewellery_uses_its_own_gst_rate(shopper):
    bag = shopper.add("LUX-ACC-017")
    assert bag["items"][0]["gst_rate"] == 0.03 and bag["tax_amount"] == 55.5


def test_quantity_changes_and_stock_limit(shopper, client):
    bag = shopper.add("LUX-SHR-007")
    item = bag["items"][0]
    assert shopper.call("PUT", f"/cart/items/{item['id']}", json={"quantity": 3})["item_count"] == 3
    stock = stock_of(item["variant_id"])
    set_quantity(item["variant_id"], 4)
    shopper.call("PUT", f"/cart/items/{item['id']}", 409, json={"quantity": 5})
    shopper.add("LUX-SHR-007", 2, expect=409)
    set_quantity(item["variant_id"], stock)
    assert shopper.call("DELETE", f"/cart/items/{item['id']}")["item_count"] == 0


def test_outfit_is_added_whole_or_not_at_all(shopper, client):
    ok, limited = product(client, "LUX-TOP-006"), product(client, "LUX-LTD-023")
    pieces = [{"product_id": p["id"], "variant_id": p["variants"][0]["id"], "quantity": 1} for p in (ok, limited)]
    shopper.post("/cart/items/bulk", 409, json={"items": pieces})
    assert shopper.get("/cart")["item_count"] == 0
    assert shopper.post("/cart/items/bulk", json={"items": pieces[:1]})["item_count"] == 1


def test_unknown_coupon_and_minimum(shopper):
    shopper.add("LUX-SHR-008")
    shopper.post("/cart/coupon", 400, json={"code": "NOPE"})
    shopper.post("/cart/coupon", 400, json={"code": "ATELIER500"})


# ---------- Checkout ----------
def test_cod_order_from_bag_to_delivery_and_points(shopper, client, admin):
    p = product(client, "LUX-DRS-002")
    variant = p["variants"][0]["id"]
    before, sold = stock_of(variant), p["sold_count"]
    shopper.add("LUX-DRS-002")
    quote = shopper.post("/orders/quote", json={"delivery_option": "express", "redeem_points": 50})
    order = shopper.checkout(delivery_option="express", redeem_points=50)["order"]
    assert order["status"] == "confirmed" and order["total_amount"] == quote["total"]
    assert stock_of(variant) == before - 1
    assert shopper.get("/cart")["item_count"] == 0
    assert product(client, "LUX-DRS-002")["sold_count"] == sold + 1
    assert shopper.get("/loyalty")["points_balance"] == 50

    invoice = client.get(f"{API}/orders/{order['id']}/invoice", headers=shopper.headers)
    assert order["order_number"] in invoice.text and "attachment" in invoice.headers["content-disposition"]

    # Skipping back or straight from confirmed to delivered is refused.
    url = f"{API}/admin/orders/{order['id']}/status"
    assert client.put(url, headers=admin, json={"status": "delivered"}).status_code == 409
    for status in ("processing", "packed", "shipped", "out_for_delivery", "delivered"):
        resp = client.put(url, headers=admin, json={"status": status, "tracking_number": "TRK1"})
        assert resp.status_code == 200, resp.text
    assert resp.json()["payment_status"] == "paid" and resp.json()["tracking_number"] == "TRK1"
    assert shopper.get("/loyalty")["points_balance"] == 50 + order["loyalty_points_earned"]
    assert any("Delivered" in n["title"] for n in _notifications(shopper))


def _notifications(shopper):
    return shopper.get("/notifications")["items"]


def test_invalid_coupon_blocks_checkout_instead_of_charging_more(shopper):
    shopper.add("LUX-SHR-008")
    shopper.checkout(expect=409, coupon_code="LUXORA15")
    assert shopper.get("/cart")["item_count"] == 1


def test_too_many_points_are_refused(shopper):
    shopper.add("LUX-DRS-002")
    shopper.checkout(expect=409, redeem_points=500)


def test_someone_elses_address_is_refused(shopper, new_shopper):
    shopper.add("LUX-SHR-008")
    shopper.post("/orders/checkout", 404, json={"address_id": new_shopper().address, "payment_method": "cod"})


def test_last_piece_cannot_be_sold_twice(new_shopper, client):
    variant = product(client, "LUX-SKT-014")["variants"][1]["id"]
    set_quantity(variant, 1)
    first, second = new_shopper(), new_shopper()
    first.add("LUX-SKT-014", variant=1)
    second.add("LUX-SKT-014", variant=1)
    first.checkout()
    second.checkout(expect=409)
    assert stock_of(variant) == 0
    set_quantity(variant, 24)


@pytest.mark.skipif(engine.dialect.name == "sqlite", reason="needs real row locks; set TEST_DATABASE_URL to run it")
def test_simultaneous_checkouts_never_oversell(new_shopper, client):
    variant = product(client, "LUX-SKT-014")["variants"][2]["id"]
    set_quantity(variant, 2)
    shoppers = [new_shopper() for _ in range(6)]
    for s in shoppers:
        s.add("LUX-SKT-014", variant=2)
        assert s.address

    def buy(s):
        return client.post(f"{API}/orders/checkout", headers=s.headers, json={"address_id": s.address, "payment_method": "cod"}).status_code

    with ThreadPoolExecutor(6) as pool:
        codes = sorted(pool.map(buy, shoppers))
    assert codes == [201, 201, 409, 409, 409, 409] and stock_of(variant) == 0
    set_quantity(variant, 24)


def test_cancel_restores_stock_points_and_coupon(shopper, client):
    variant = product(client, "LUX-TRS-009")["variants"][0]["id"]
    before = stock_of(variant)
    shopper.add("LUX-TRS-009")
    shopper.post("/cart/coupon", json={"code": "LUXORA15"})
    order = shopper.checkout(redeem_points=100)["order"]
    assert shopper.get("/loyalty")["points_balance"] == 0
    result = shopper.post(f"/orders/{order['id']}/cancel", json={"reason": "Changed my mind"})
    assert result["order"]["status"] == "cancelled" and result["order"]["refunds"] == []
    assert stock_of(variant) == before
    assert shopper.get("/loyalty")["points_balance"] == 100
    shopper.post(f"/orders/{order['id']}/cancel", 409, json={"reason": "Changed my mind"})


def test_orders_are_private(shopper, new_shopper):
    shopper.add("LUX-SHR-008")
    order_id = shopper.checkout()["order"]["id"]
    other = new_shopper()
    other.get(f"/orders/{order_id}", 404)
    other.get(f"/orders/{order_id}/invoice", 404)
    other.post(f"/orders/{order_id}/cancel", 404, json={"reason": "Not my order"})


# ---------- Drops ----------
def test_unreleased_drop_needs_early_access(shopper, client, admin):
    shopper.add("LUX-LTD-023", expect=409)
    resp = client.post(f"{API}/admin/customers/{shopper.id}/loyalty", headers=admin, json={"points_delta": 5000, "description": "Goodwill"})
    assert resp.status_code == 200
    shopper.add("LUX-LTD-023", expect=409)  # a manual adjustment is not a tier
    with SessionLocal() as s:
        apply_reward_transaction(s, shopper.id, 2500, "earn_purchase", "Test tier")
        s.commit()
    assert shopper.add("LUX-LTD-023")["item_count"] == 1


# ---------- Razorpay ----------
@pytest.fixture()
def online_order(shopper, gateway):
    shopper.add("LUX-TOP-006")
    body = shopper.checkout("razorpay")
    return body["order"], body["razorpay"]


def _verify(shopper, order, rz, payment_id, signature, expect=200):
    return shopper.post("/payments/razorpay/verify", expect, json={
        "order_id": order["id"], "razorpay_order_id": rz["order_id"], "razorpay_payment_id": payment_id, "razorpay_signature": signature})


def test_online_payment_is_unavailable_without_keys(shopper):
    shopper.add("LUX-SHR-008")
    shopper.checkout("razorpay", expect=503)


def test_payment_needs_a_genuine_signature(shopper, gateway, online_order):
    order, rz = online_order
    assert order["status"] == "pending_payment" and rz["amount"] == round(order["total_amount"] * 100)
    assert "secret" not in str(rz).lower()
    _verify(shopper, order, rz, "pay_x", "f" * 64, expect=400)
    after = shopper.get(f"/orders/{order['id']}")
    assert (after["status"], after["payment_status"]) == ("pending_payment", "pending")
    assert _verify(shopper, order, rz, "pay_ok1", gateway.sign(rz["order_id"], "pay_ok1"))["status"] == "confirmed"
    assert shopper.get("/cart")["item_count"] == 0


def test_someone_else_cannot_verify(new_shopper, gateway, online_order):
    order, rz = online_order
    _verify(new_shopper(), order, rz, "pay_other", gateway.sign(rz["order_id"], "pay_other"), expect=404)


def test_webhook_checks_signature_amount_and_is_idempotent(shopper, client, gateway, online_order):
    order, rz = online_order
    entity = {"id": "pay_hook1", "order_id": rz["order_id"], "amount": rz["amount"], "currency": "INR", "method": "upi"}
    assert gateway.webhook(client, "payment.captured", "payment", entity, secret="wrong").status_code == 400
    gateway.webhook(client, "payment.captured", "payment", {**entity, "amount": 100})
    assert shopper.get(f"/orders/{order['id']}")["status"] == "pending_payment"
    for _ in range(2):
        assert gateway.webhook(client, "payment.captured", "payment", entity).status_code == 200
    _verify(shopper, order, rz, "pay_hook1", gateway.sign(rz["order_id"], "pay_hook1"))
    after = shopper.get(f"/orders/{order['id']}")
    assert after["payment_status"] == "paid"
    assert [h["status"] for h in after["status_history"]].count("confirmed") == 1


def test_failed_attempt_can_be_retried(shopper, client, gateway, online_order):
    order, rz = online_order
    gateway.webhook(client, "payment.failed", "payment", {"id": "pay_f", "order_id": rz["order_id"]})
    assert shopper.get(f"/orders/{order['id']}")["payment_status"] == "failed"
    again = shopper.post(f"/orders/{order['id']}/pay")["razorpay"]
    assert again["order_id"] == rz["order_id"]
    _verify(shopper, order, rz, "pay_retry", gateway.sign(rz["order_id"], "pay_retry"))
    shopper.post(f"/orders/{order['id']}/pay", 409)


def test_gateway_outage_leaves_bag_and_stock_alone(shopper, client, gateway):
    variant = product(client, "LUX-TOP-006")["variants"][0]["id"]
    before = stock_of(variant)
    shopper.add("LUX-TOP-006")
    gateway.fail = True
    shopper.checkout("razorpay", expect=502)
    assert stock_of(variant) == before and shopper.get("/cart")["item_count"] == 1 and shopper.get("/orders") == []


def test_cancelling_a_paid_order_really_refunds(shopper, client, gateway, online_order, admin):
    order, rz = online_order
    _verify(shopper, order, rz, "pay_ref1", gateway.sign(rz["order_id"], "pay_ref1"))
    gateway.fail = True
    result = shopper.post(f"/orders/{order['id']}/cancel", json={"reason": "Changed my mind"})["order"]
    assert result["payment_status"] == "refund_pending" and result["refunds"][0]["status"] == "failed"
    gateway.fail, gateway.refund_status = False, "pending"
    refund = next(r for r in client.get(f"{API}/admin/refunds", headers=admin).json() if r["order_id"] == order["id"])
    assert client.post(f"{API}/admin/refunds/{refund['id']}/retry", headers=admin).json() == {"status": "pending"}
    assert gateway.refunds == [("pay_ref1", Decimal(str(order["total_amount"])))]
    refund = next(r for r in client.get(f"{API}/admin/refunds", headers=admin).json() if r["order_id"] == order["id"])
    gateway.webhook(client, "refund.processed", "refund", {"id": refund["provider_refund_id"]})
    after = shopper.get(f"/orders/{order['id']}")
    assert after["payment_status"] == "refunded" and after["refunds"][0]["status"] == "processed"


def test_abandoned_order_expires_and_late_money_goes_back(shopper, client, gateway, online_order, db):
    order, rz = online_order
    variant = order["items"][0]["variant_id"]
    held = stock_of(variant)
    db.query(Order).filter(Order.id == order["id"]).update({"created_at": utcnow() - timedelta(hours=2)})
    db.commit()
    assert expire_unpaid_orders(db) >= 1
    assert shopper.get(f"/orders/{order['id']}")["status"] == "cancelled" and stock_of(variant) == held + 1
    entity = {"id": "pay_late", "order_id": rz["order_id"], "amount": rz["amount"], "currency": "INR"}
    gateway.webhook(client, "payment.captured", "payment", entity)
    after = shopper.get(f"/orders/{order['id']}")
    assert after["status"] == "cancelled" and after["payment_status"] == "refunded" and len(gateway.refunds) == 1


def test_expiry_keeps_an_order_that_was_paid_but_not_reported(shopper, gateway, online_order, db):
    order, _ = online_order
    db.query(Order).filter(Order.id == order["id"]).update({"created_at": utcnow() - timedelta(hours=2)})
    db.commit()
    gateway.captured = {"id": "pay_recon", "method": "card"}
    expire_unpaid_orders(db)
    assert shopper.get(f"/orders/{order['id']}")["status"] == "confirmed"
    assert db.query(Payment).filter(Payment.order_id == order["id"]).one().provider_payment_id == "pay_recon"


def test_paise_conversion_is_exact():
    assert razorpay_service.to_paise(Decimal("1149.99")) == 114999


# ---------- Returns ----------
@pytest.fixture()
def delivered_order(shopper, client, admin):
    shopper.add("LUX-JNS-013")
    order = shopper.checkout()["order"]
    for status in ("shipped", "delivered"):
        assert client.put(f"{API}/admin/orders/{order['id']}/status", headers=admin, json={"status": status}).status_code == 200
    return shopper.get(f"/orders/{order['id']}")


def _return_id(client, admin, order):
    return next(r["id"] for r in client.get(f"{API}/admin/returns", headers=admin).json() if r["order_id"] == order["id"])


def test_return_ends_in_a_manual_refund_for_cash(shopper, client, admin, delivered_order):
    order, variant = delivered_order, delivered_order["items"][0]["variant_id"]
    before = stock_of(variant)
    shopper.post(f"/orders/{order['id']}/returns", 201, json={"request_type": "return", "reason": "Size too small"})
    url = f"{API}/admin/returns/{_return_id(client, admin, order)}"
    assert client.put(url, headers=admin, json={"status": "refunded"}).status_code == 409
    for status in ("approved", "picked_up", "refunded"):
        resp = client.put(url, headers=admin, json={"status": status})
        assert resp.status_code == 200, resp.text
    assert resp.json()["refund_status"] == "manual" and stock_of(variant) == before + 1
    assert shopper.get("/loyalty")["points_balance"] == 100  # the points this order earned are gone again
    refund = next(r for r in client.get(f"{API}/admin/refunds", headers=admin).json() if r["order_id"] == order["id"])
    client.post(f"{API}/admin/refunds/{refund['id']}/mark-paid", headers=admin)
    assert shopper.get(f"/orders/{order['id']}")["payment_status"] == "refunded"


def test_exchange_swaps_stock(shopper, client, admin, delivered_order):
    order, item = delivered_order, delivered_order["items"][0]
    options = shopper.get(f"/orders/{order['id']}/exchange-options/{item['id']}")
    new = options[0]
    old_before, new_before = stock_of(item["variant_id"]), stock_of(new["id"])
    shopper.post(f"/orders/{order['id']}/returns", 400, json={"request_type": "exchange", "reason": "Size too small"})
    shopper.post(f"/orders/{order['id']}/returns", 201, json={"request_type": "exchange", "reason": "Size too small", "item_id": item["id"], "variant_id": new["id"]})
    url = f"{API}/admin/returns/{_return_id(client, admin, order)}"
    for status in ("approved", "picked_up", "completed"):
        assert client.put(url, headers=admin, json={"status": status}).status_code == 200
    after = shopper.get(f"/orders/{order['id']}")
    assert after["status"] == "delivered" and after["items"][0]["size"] == new["size"]
    assert stock_of(item["variant_id"]) == old_before + 1 and stock_of(new["id"]) == new_before - 1


def test_return_before_delivery_is_refused(shopper):
    shopper.add("LUX-SHR-008")
    order = shopper.checkout()["order"]
    shopper.post(f"/orders/{order['id']}/returns", 409, json={"request_type": "return", "reason": "Size too small"})
