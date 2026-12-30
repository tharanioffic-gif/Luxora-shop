# LUXORA

A fashion shop with styling tools: React and Vite in the browser, FastAPI and PostgreSQL behind it.

- **Shop:** catalogue with filters and search, bag, coupons, GST, checkout with Razorpay or cash on delivery, order tracking, invoices, returns and exchanges.
- **Styling:** AI stylist chat, outfit builder, style quiz, size finder, virtual try-on.
- **Members:** points and levels, timed drops with early access, wishlist alerts, community posts, verified reviews.
- **Staff:** products and stock, orders, returns and refunds, customers, coupons, newsletter, analytics with CSV export, moderation, audit log.

## Run it

You need Python 3.12 and Node 22.22 or later in the 22 series (24.15+ and 26 also work).

```powershell
# Terminal 1: API on http://localhost:8000, documentation at /docs
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS and Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # macOS and Linux: cp
uvicorn app.main:app --reload

# Terminal 2: shop on http://localhost:5173
cd frontend
npm install
npm run dev
```

In development the API creates its database, applies migrations and adds demo data when it starts. SQLite is the default, so there is nothing else to install.

With Docker (Compose 2.24 or later) and PostgreSQL instead: `docker compose up --build`, then open http://localhost:8080.

### Demo accounts

| Who | Email | Password |
|---|---|---|
| Customer, Gold level | `ananya@luxora.fashion` | `LuxoraClient@2026` |
| Administrator, at `/admin/login` | `admin@luxora.fashion` | `LuxoraAdmin@2026!` |

Coupons: `LUXORA15`, `ATELIER500`, `FREESHIP`.

## Outside services

Everything runs without keys, except where the table says otherwise. Put keys in `backend/.env` and restart the API. `/health` shows which ones are switched on.

| Service | Settings | Without it |
|---|---|---|
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Online payment is disabled; cash on delivery works |
| Gemini or OpenAI | `AI_PROVIDER` and the matching key | The stylist picks from the catalogue by rules |
| Virtual try-on | `TRYON_PROVIDER=fashn`, `TRYON_API_KEY` | The page says it is not set up. No preview is ever faked |
| Cloudinary | three `CLOUDINARY_` settings | Files stay on the server's disk |
| Email (SMTP) | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Messages go to the log; newsletters are disabled |

### Trying Razorpay

1. In the Razorpay dashboard, switch to test mode and create an API key. Set the ID and secret.
2. Add a webhook for `https://<your public API>/api/v1/payments/razorpay/webhook` with the events `payment.captured`, `payment.failed`, `refund.processed` and `refund.failed`. Use its secret as `RAZORPAY_WEBHOOK_SECRET`. On your own computer this needs a tunnel; payments also work without the webhook, because the API verifies the signature when the customer returns.
3. Pay with one of Razorpay's published test cards or test UPI addresses.

An order counts as paid only after the server has checked Razorpay's signature.

## Rules worth knowing

- **GST** is added to the displayed price at checkout. Clothing is 5% up to ₹2,500 a piece and 18% above. A product can have its own rate in the admin form. Have an accountant confirm the rates and the approach before you sell.
- **Delivery** costs ₹149, free from ₹2,999 of pieces before coupons. Express costs ₹299 and is free for Gold and Platinum.
- **Points:** one point is worth ₹1. They are earned on delivery and taken back on refund.
- **Unpaid online orders** are cancelled after 30 minutes and their stock is released.
- **Roles:** moderators see only the moderation screen. Administrators run the shop. Only super administrators change staff roles.

## Tests

```powershell
cd backend
python -m pytest                # uses its own temporary database

cd frontend
npm test                        # components and API client
npx playwright install chromium # once
npm run test:e2e                # whole shopping journeys in a browser
```

The browser tests start their own API and shop on ports 8100 and 5183 with a temporary database. To run the backend tests on PostgreSQL, set `TEST_DATABASE_URL` to an **empty** database: its tables are dropped.

## Changing the database

Edit the models in `backend/app/models`, then:

```powershell
cd backend
alembic revision --autogenerate -m "what changed"
# read the new file in alembic/versions before going on
alembic upgrade head
```

Commit the migration with the code. Production only ever runs `alembic upgrade head`.

## Where things are

```
backend/app/api        routes            backend/app/services   pricing, orders, payments, AI, email
backend/app/models     tables            backend/app/seed.py    demo data
frontend/src/pages     screens           frontend/src/pages/admin   staff area
frontend/e2e           browser tests     frontend/tests         component tests
```

To put it online, see [DEPLOYMENT.md](DEPLOYMENT.md).
