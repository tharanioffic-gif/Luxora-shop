"""Tests run the real app: real migrations, real seed, real database.

SQLite in a temporary folder by default. Set TEST_DATABASE_URL to an EMPTY PostgreSQL database to run the
same suite there, including the row-locking tests that SQLite cannot exercise.
"""
import hashlib
import hmac
import itertools
import json
import os
import sys
import tempfile

import pytest
from fastapi.testclient import TestClient

_tmp = tempfile.mkdtemp(prefix="luxora-tests-")
os.environ.update(
    ENVIRONMENT="development",
    DATABASE_URL=os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_tmp.replace(os.sep, '/')}/test.db",
    RATE_LIMIT_PER_MINUTE="100000",
    AUTH_RATE_LIMIT_PER_MINUTE="100000",
    RUN_BACKGROUND_JOBS="false",
    SEED_DEMO_DATA="true",
    UPLOAD_DIR=f"{_tmp}/uploads",
    PRIVATE_UPLOAD_DIR=f"{_tmp}/private",
    FIRST_ADMIN_EMAIL="admin@luxora.fashion",
    FIRST_ADMIN_PASSWORD="LuxoraAdmin@2026!",
)
# Never let a developer's own .env send test traffic to a real provider.
for _name in ("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "GEMINI_API_KEY", "OPENAI_API_KEY",
              "TRYON_API_KEY", "TRYON_PROVIDER", "SMTP_HOST", "CLOUDINARY_CLOUD_NAME"):
    os.environ[_name] = ""

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from app.core.config import settings  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models.catalog import Inventory, Product  # noqa: E402
from app.services import razorpay_service  # noqa: E402

API = "/api/v1"
_counter = itertools.count(1)


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db():
    with SessionLocal() as session:
        yield session


def login_headers(client, email, password, admin=False):
    path = f"{API}/auth/admin/login" if admin else f"{API}/auth/login"
    resp = client.post(path, json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin(client):
    return login_headers(client, "admin@luxora.fashion", "LuxoraAdmin@2026!", admin=True)


class Shopper:
    """A brand-new customer, so tests never depend on each other's bags, points or orders."""

    def __init__(self, client, **register):
        self.client = client
        self.email = f"shopper{next(_counter)}@luxora-test.com"
        self.password = "StrongPassword!123"
        resp = client.post(f"{API}/auth/register", json={"email": self.email, "password": self.password, "full_name": "Test Shopper", **register})
        assert resp.status_code == 201, resp.text
        self.registration = resp.json()
        self.id = self.registration["user"]["id"]
        self.headers = {"Authorization": f"Bearer {self.registration['access_token']}"}
        self._address = None

    def call(self, method, path, expect=200, **kwargs):
        resp = self.client.request(method, API + path, headers=self.headers, **kwargs)
        assert resp.status_code == expect, f"{method} {path}: {resp.status_code} {resp.text}"
        return resp.json()

    def get(self, path, expect=200, **kw):
        return self.call("GET", path, expect, **kw)

    def post(self, path, expect=200, **kw):
        return self.call("POST", path, expect, **kw)

    @property
    def address(self):
        if not self._address:
            self._address = self.post("/users/addresses", 201, json={
                "label": "Home", "recipient_name": "Test Shopper", "phone": "9820144520", "line1": "12 Test Lane",
                "city": "Mumbai", "state": "Maharashtra", "postal_code": "400001", "is_default": True})["id"]
        return self._address

    def add(self, sku, quantity=1, expect=200, variant=0):
        p = product(self.client, sku)
        return self.post("/cart/items", expect, json={"product_id": p["id"], "variant_id": p["variants"][variant]["id"], "quantity": quantity})

    def checkout(self, method="cod", expect=201, **kw):
        return self.post("/orders/checkout", expect, json={"address_id": self.address, "payment_method": method, **kw})


@pytest.fixture()
def shopper(client):
    return Shopper(client)


@pytest.fixture()
def new_shopper(client):
    return lambda **kw: Shopper(client, **kw)


SLUGS = {}


def product(client, sku):
    if not SLUGS:
        with SessionLocal() as s:
            SLUGS.update(dict(s.query(Product.sku, Product.slug).all()))
    return client.get(f"{API}/catalog/products/{SLUGS[sku]}").json()["product"]


def stock_of(variant_id):
    with SessionLocal() as s:
        return s.query(Inventory).filter(Inventory.variant_id == variant_id).one().quantity


def set_quantity(variant_id, quantity):
    with SessionLocal() as s:
        s.query(Inventory).filter(Inventory.variant_id == variant_id).update({"quantity": quantity})
        s.commit()


@pytest.fixture()
def gateway(monkeypatch):
    """Razorpay with test keys. Signatures are checked for real; only the network calls are replaced."""
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_key")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "test_secret")
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "hook_secret")

    class Gateway:
        refunds = []
        refund_status = "processed"
        captured = None
        fail = False

        def sign(self, order_id, payment_id, secret="test_secret"):
            return hmac.new(secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()

        def webhook(self, client, event, entity_name, entity, secret="hook_secret"):
            body = json.dumps({"event": event, "payload": {entity_name: {"entity": entity}}}).encode()
            signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
            return client.post(f"{API}/payments/razorpay/webhook", content=body, headers={"X-Razorpay-Signature": signature})

    gw = Gateway()
    gw.refunds = []

    def create_order(amount, receipt, notes=None):
        if gw.fail:
            raise ConnectionError("gateway down")
        return {"id": f"order_{next(_counter)}{receipt}"}

    def create_refund(payment_id, amount, receipt):
        if gw.fail:
            raise ConnectionError("gateway down")
        gw.refunds.append((payment_id, amount))
        return {"id": f"rfnd_{next(_counter)}{payment_id}", "status": gw.refund_status}

    monkeypatch.setattr(razorpay_service, "create_razorpay_order", create_order)
    monkeypatch.setattr(razorpay_service, "create_refund", create_refund)
    monkeypatch.setattr(razorpay_service, "find_captured_payment", lambda order_id, amount: gw.captured)
    return gw
