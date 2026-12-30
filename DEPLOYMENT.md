# Deploying LUXORA

Database on Neon, API on Render, shop on Vercel. Do them in this order, because each step needs an address from the one before.

## Before you start

- Put the project in a Git repository. `.gitignore` already leaves out `.env` files, databases and uploads.
- Have a Cloudinary account ready. A Render web service without a paid disk loses its files on every deploy, so photos need Cloudinary.
- Choose a strong administrator password. The API refuses to start in production with the demo password, a weak `SECRET_KEY`, or SQLite.

## 1. Neon: the database

Create a project and copy its connection string. Take the **direct** one, not the pooled one, because migrations run over it. It looks like `postgresql://user:password@host/neondb?sslmode=require` and can be pasted as it is.

## 2. Render: the API

1. Choose **New, Blueprint** and pick the repository. `render.yaml` describes the service.
2. Render asks for the values below. Leave the rest empty until you need them.

| Setting | Value |
|---|---|
| `DATABASE_URL` | the string from Neon |
| `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD` | your own administrator |
| `PUBLIC_API_URL` | `https://<your service>.onrender.com` |
| `FRONTEND_URL`, `BACKEND_CORS_ORIGINS` | the shop's address. Use a placeholder now and correct it after step 3 |
| `CLOUDINARY_…` | the three values from your Cloudinary dashboard |
| `SELLER_GSTIN`, `SELLER_ADDRESS` | printed on invoices |

3. Deploy, then open `https://<your service>.onrender.com/health`. It should say `"database": "connected"`.

Each start runs `alembic upgrade head` and `python -m app.seed` first. The seed step only creates what is missing: roles and the first administrator. For a demonstration site, set `SEED_DEMO_DATA=true` before the first start. Do not do that for a real shop, since the demo passwords are published in the README.

Keep one instance. Rate limits and the job that cancels unpaid orders, announces drops and gives birthday points run inside the process. That job also stops while a free service is asleep, so use a paid plan for a real shop.

A free Render service sleeps after 15 minutes without a visitor. To avoid that wait, the API calls its own `/ping` every 10 minutes when it runs on Render. Set `KEEP_AWAKE=false` to switch this off. It uses almost all of the 750 free hours a workspace gets each month, so run only one free service there. If you add an outside uptime monitor, point it at `/ping`, not `/health`: `/health` wakes the database, and a free Neon database that never sleeps runs out of its monthly allowance.

## 3. Vercel: the shop

1. Import the repository and set **Root Directory** to `frontend`. Vercel recognises Vite.
2. Add `VITE_API_URL` with the Render address, without a slash at the end. Add the contact and social settings from `frontend/.env.example`.
3. Deploy. Then put the final address into `FRONTEND_URL` and `BACKEND_CORS_ORIGINS` on Render.

`VITE_` values are built into the page, so redeploy after changing one, and never put a secret in them.

## 4. Payments, email and AI

- **Razorpay:** set the key ID, the key secret and the webhook secret together. The API will not start with the keys alone. The webhook address is `https://<your service>.onrender.com/api/v1/payments/razorpay/webhook`, with the events `payment.captured`, `payment.failed`, `refund.processed` and `refund.failed`. Start with test keys, place an order, refund it, and only then switch to live keys.
- **Email:** set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` and a `SMTP_FROM_EMAIL` on a domain you control. Customers cannot reset a password until this works.
- **Stylist:** set `GEMINI_API_KEY`, or `AI_PROVIDER=openai` with `OPENAI_API_KEY`.
- **Try-on:** set `TRYON_PROVIDER=fashn` and `TRYON_API_KEY`. Customer photos are then sent to that provider, so name it in your privacy policy.

## 5. Before the first customer

- Sign in at `/admin/login` and add your categories, size charts and products.
- Place one order for each payment method, and cancel or return it.
- Reset a password with a real email address.
- Have an accountant confirm GST rates, and that adding GST at checkout instead of including it in the displayed price is right for you.
- Have someone qualified read the privacy, terms and returns pages. They describe what the software does and are not legal advice.
- Replace the demo photography with your own.

## Updating

Push to the branch. Render migrates and restarts; Vercel rebuilds. Create migrations on your own computer, read them, and commit them. Never generate one against the production database. Take a Neon branch or backup before a migration that removes anything.

## When something is wrong

| What you see | Where to look |
|---|---|
| The API stops at once with "Unsafe production configuration" | The message lists the settings to fix |
| The shop loads but shows "We can't reach the store" | `VITE_API_URL`, and `BACKEND_CORS_ORIGINS` must match the shop's address exactly |
| Online payment is greyed out | `/health` shows whether Razorpay is switched on |
| Paid orders stay unpaid | The webhook's address, events and secret in the Razorpay dashboard |
| Photos vanish after a deploy | Cloudinary is not set |

Errors are written to the Render log. Passwords, tokens and keys are masked there.
