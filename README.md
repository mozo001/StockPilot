# StockPilot

Multi-tenant inventory, catalog, procurement, sales order, and audit-ledger platform built with **Django + Django REST Framework (SimpleJWT)**, **PostgreSQL (Neon/local)**, **Redis + Celery** (optional/gated for serverless), and a **Vite + React + TypeScript** frontend.

---

## Screenshots

> Note: Commit your screenshots under `docs/screenshots/` in the repository so GitHub/GitLab renders them reliably.

- **Organization & Team (RBAC):** `![Organization & Team](docs/screenshots/2026_12_20_13_10_15_screenshot_2.png)`
- **New Sales Order Modal:** `![New Sales Order Modal](docs/screenshots/2026_12_20_13_10_03_screenshot_2.png)`
- **Orders (Sales & Purchase):** `![Orders](docs/screenshots/2026_12_20_13_09_53_screenshot_2.png)`
- **New Purchase Order Modal:** `![New Purchase Order Modal](docs/screenshots/2026_12_20_13_09_40_screenshot_2.png)`
- **Low Stock Alerts:** `![Low Stock Alerts](docs/screenshots/2026_12_20_13_09_27_screenshot_2.png)`
- **Stock Ledger & Record Movement Modal:** `![Stock Ledger](docs/screenshots/2026_12_20_13_09_13_screenshot_2.png)`
- **Suppliers & Create Supplier Modal:** `![Suppliers](docs/screenshots/2026_12_20_13_08_54_screenshot_2.png)`
- **Create Product Modal:** `![Create Product Modal](docs/screenshots/2026_12_20_13_08_37_screenshot_2.png)`
- **Products Catalog:** `![Products Catalog](docs/screenshots/2026_12_20_13_08_25_screenshot_2.png)`
- **Operations Dashboard:** `![Operations Dashboard](docs/screenshots/2026_12_20_13_08_11_screenshot_2.png)`

---

## Architecture & Modules

- **Backend (`backend/`)**
  - `config/` — Django settings, dynamic `ALLOWED_HOSTS` / `CSRF_TRUSTED_ORIGINS`, serverless-safe `config/__init__.py` Celery guard, and `config/celery.py`
  - `organizations/` — Tenant workspaces (e.g., `MOZO`), membership, and RBAC (`ORG_ADMIN`, `WAREHOUSE_MANAGER`, `SALES_OPERATOR`, `AUDITOR`)
  - `accounts/` — Custom user auth + SimpleJWT token/refresh endpoints
  - `catalog/` — SKUs, pricing, units of measure (`PCS`), active flags, and `on_hand` / `reserved` / `available` balances
  - `suppliers/` & `inventory/` — Vendor records, immutable stock ledger (`PURCHASE_IN`, `SALE_OUT`, `ADJUSTMENT`), and low-stock alert resolution
  - `orders/` — Purchase Orders (`DRAFT` -> approved -> `PARTIALLY_RECEIVED` / `RECEIVED`) and Sales Orders (`DRAFT` -> confirmed/reserved -> `FULFILLED`)
  - `reporting/` — Aggregated dashboard metrics
- **Frontend (`frontend/`)**
  - Vite + React + TypeScript SPA with Bearer token storage, refresh-on-401 handling, tenant-scoped views, and modal workflows

---

## Repository Layout

```text
StockPilot/
├── backend/
│   ├── config/
│   │   ├── __init__.py        # Guarded Celery import (ENABLE_CELERY)
│   │   ├── celery.py
│   │   ├── settings.py
│   │   └── urls.py
│   ├── manage.py
│   ├── pyproject.toml
│   └── .env.example
├── frontend/
│   ├── src/
│   ├── index.html
│   ├── package.json
│   ├── vercel.json
│   └── .env.example
└── docs/
    └── screenshots/
```

---

## Quick Start (Local Development)

### Prerequisites

- Python `3.12+` (with `uv` or `pip` + virtualenv)
- Node.js `20+` and `npm`
- PostgreSQL `16+` (local service or Neon connection string)
- Redis `7+` (optional for local web-only runs if `ENABLE_CELERY=0` and `REDIS_URL` is unset/handled)

### 1. Clone the Repository

```bash
git clone https://github.com/mozo001/StockPilot.git
cd StockPilot
```

### 2. Configure & Start the Backend (`backend/`)

```bash
cd backend
cp .env.example .env
```

Edit `backend/.env` with your local values:

```dotenv
DJANGO_SECRET_KEY=replace-with-a-long-random-secret-key
DJANGO_DEBUG=True
DJANGO_ENV=development
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/stockpilot
REDIS_URL=redis://127.0.0.1:6379/0
ENABLE_CELERY=0
```

Create the virtual environment, install dependencies, run migrations, and start the API server:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 127.0.0.1:8000
```

### 3. Configure & Start the Frontend (`frontend/`)

Open a second terminal from the repository root:

```bash
cd frontend
cp .env.example .env.local
```

Ensure `frontend/.env.local` contains:

```dotenv
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_DEFAULT_ORG_SLUG=MOZO
```

Install dependencies, verify the production TypeScript/Vite build, and launch the dev server:

```bash
npm ci
npm run build
npm run dev
```

Open `http://localhost:5173` and sign in with your backend user credentials.

### 4. Optional: Run Celery Worker (Background Tasks)

If you enable background processing locally:

```bash
cd backend
source .venv/bin/activate
ENABLE_CELERY=1 celery -A config worker -l info
```

---

## Deployment Notes (Vercel + Neon)

- **Split Projects:** Deploy `backend/` and `frontend/` as separate Vercel projects pointing to `mozo001/StockPilot`.
- **Backend Env Vars:** Set `DJANGO_SECRET_KEY`, `DATABASE_URL` (Neon pooler/connection URI), `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, and keep `ENABLE_CELERY` unset or `0` for serverless functions.
- **Frontend Env Vars:** Set `VITE_API_BASE_URL` to your stable backend URL (no trailing slash) and include `frontend/vercel.json` SPA rewrites so client routes like `/login` and `/orders` do not 404 on reload.

---

## Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `ModuleNotFoundError: No module named 'celery'` on serverless startup | Unguarded import in `backend/config/__init__.py` | Guard `from .celery import app as celery_app` behind `ENABLE_CELERY == "1"` |
| `DisallowedHost` (`400`) | Preview/production host missing from allowlist | Include `DJANGO_ALLOWED_HOSTS` and `VERCEL_*` host fallbacks in `settings.py` |
| CORS preflight failure in browser | Frontend origin missing from backend env | Add exact `https://<frontend-domain>` to `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`, then redeploy |
| `ENOENT` on `frontend/.env.example` or `package.json` | Running commands from `backend/` instead of repo root | `cd /path/to/StockPilot` before referencing `frontend/` |