# StockPilot

**StockPilot** is a multi-tenant SaaS inventory, warehouse, and sales management platform built with **Django**, **Django REST Framework (DRF)**, **SimpleJWT**, **PostgreSQL**, **Redis**, **Celery**, **Docker**, and a **React / TypeScript** frontend.

---

## Architecture & Key Features

* **Multi-Tenant Isolation:** Organization-scoped data model (`organizations`) paired with custom `User` authentication (`accounts.User` with `email` as `USERNAME_FIELD`) and role-based access control (`PLATFORM_ADMIN`, `ORG_ADMIN`, `WAREHOUSE_MANAGER`, `SALES_OPERATOR`, `AUDITOR`).
* **Atomic Tenant Onboarding:** `POST /api/v1/accounts/users/register/` creates an `Organization` (with unique slug generation) and an initial `ORG_ADMIN` user inside a single atomic database transaction, returning SimpleJWT `access` and `refresh` tokens along with user details.
* **Modular Domain Architecture:** `organizations`, `accounts`, `catalog`, `inventory`, `orders`, and `reporting` exposed under `/api/v1/`.
* **Background Processing & Caching:** Redis-backed caching and Celery worker/broker configuration for asynchronous background jobs.
* **OpenAPI / Swagger Documentation:** Interactive API schema and Swagger UI powered by `drf-spectacular`.
* **Containerized Runtime:** Multi-stage Python 3.12 Docker build served via Gunicorn alongside PostgreSQL and Redis services.

---

## Screenshots

### API Endpoints Overview (Swagger UI)
![StockPilot API Endpoints in Swagger UI](docs/screenshots/swagger-endpoints.png)

### Tenant Registration Endpoint (`POST /api/v1/accounts/users/register/`)
![StockPilot Registration Endpoint Schema](docs/screenshots/swagger-register.png)

> **Note:** Save your screenshots under `docs/screenshots/swagger-endpoints.png` and `docs/screenshots/swagger-register.png` (and optionally add screenshots of your React UI such as the registration/login page and inventory dashboard) before pushing to GitHub.

---

## Project Structure

```text
StockPilot/
├── backend/
│   ├── accounts/          # Custom User model, RBAC permissions, serializers, viewsets
│   ├── organizations/     # Tenant Organization model and logic
│   ├── catalog/           # Product catalog & supplier models/endpoints
│   ├── inventory/         # Warehouse stock & low-stock alert models/endpoints
│   ├── orders/            # Purchase & sales order models/endpoints
│   ├── reporting/         # Analytics & reporting endpoints/tasks
│   ├── config/            # Django settings, URL routing, WSGI/ASGI, Celery
│   ├── Dockerfile         # Multi-stage backend Docker build
│   └── requirements.txt   # Python dependencies
├── frontend/              # React + TypeScript application (Vite)
├── docs/
│   └── screenshots/       # README images
├── .env                   # Local environment variables (gitignored)
├── docker-compose.yml     # Orchestration for db, redis, web, worker
└── README.md
```

---

## Prerequisites

* **Docker** & **Docker Compose** (v2+)
* **Node.js** (v18+) & **npm** (or `pnpm` / `yarn`) for running the React/TypeScript frontend
* **PostgreSQL** connection details (local Docker `db` service or a managed PostgreSQL database such as Neon)
* **Git**

---

## Quick Start (Docker + Backend + Frontend)

### 1. Clone the Repository

```bash
git clone <your-github-repo-url> StockPilot
cd StockPilot
```

### 2. Configure Environment Variables

Create a `.env` file in the project root (`StockPilot/.env`) and configure the required variables:

```env
# Django Core
DJANGO_SECRET_KEY=replace-with-a-strong-random-key-at-least-50-chars
DJANGO_DEBUG=True
DJANGO_ENV=development
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

# Database (PostgreSQL)
POSTGRES_DB=stockpilot
POSTGRES_USER=stockpilot
POSTGRES_PASSWORD=change-me-in-production
POSTGRES_HOST=db
POSTGRES_PORT=5432

# Redis & Celery
REDIS_URL=redis://redis:6379/0
CELERY_BROKER_URL=redis://redis:6379/1
CELERY_RESULT_BACKEND=redis://redis:6379/2

# JWT (SimpleJWT)
JWT_ACCESS_MINUTES=15
JWT_REFRESH_DAYS=7
JWT_ROTATE_REFRESH=True
JWT_BLACKLIST_AFTER_ROTATION=True

# CORS (Frontend Origin)
CORS_ALLOWED_ORIGINS=http://localhost:5173
```

> **Security Tip:** Generate a cryptographic key of at least 32+ bytes (50+ URL-safe characters) for `DJANGO_SECRET_KEY` (e.g., `python3 -c 'import secrets; print(secrets.token_urlsafe(48))'`) so HS256 JWT signing meets RFC 7518 key-length requirements. Never commit `.env` to version control.

### 3. Build and Start Backend Services

Build the Docker images and start all backend containers (`db`, `redis`, `web`, `worker`):

```bash
docker compose up -d --build
```

Verify running containers and inspect startup logs:

```bash
docker compose ps
docker compose logs -f --tail 50 web
```

### 4. Generate and Apply Database Migrations

Generate initial migrations for all local Django apps (if not already committed) and apply migrations to PostgreSQL:

```bash
docker compose exec web python manage.py makemigrations organizations accounts catalog inventory orders reporting
docker compose exec web python manage.py migrate
```

*(Optional)* Create a platform administrator account:

```bash
docker compose exec web python manage.py createsuperuser
```

### 5. Run the Frontend (React / TypeScript)

Open a new terminal, install dependencies, and start the Vite development server:

```bash
cd frontend
npm install
npm run dev
```

The frontend will be available at `http://localhost:5173` and connect to the backend API at `http://localhost:8000/api/v1/`.

---

## API Usage & Authentication Flow

### Base Endpoints

* **API v1 Base URL:** `http://localhost:8000/api/v1/`
* **Swagger / OpenAPI Docs:** `http://localhost:8000/api/docs/`
* **Django Admin Panel:** `http://localhost:8000/admin/`

### 1. Register a New Tenant Organization & Admin User

`POST /api/v1/accounts/users/register/`

```json
{
  "email": "admin@acme-inventory.com",
  "password": "StrongPassword#2026!",
  "full_name": "Alex Morgan",
  "organization_name": "Acme Inventory Ltd"
}
```

**Response (`201 Created`):** Returns `access` and `refresh` JWT tokens along with the serialized `user` profile.

### 2. Obtain, Refresh, and Verify JWT Tokens

* **Obtain Token Pair:** `POST /api/v1/auth/token/` with `{"email": "...", "password": "..."}`
* **Refresh Access Token:** `POST /api/v1/auth/token/refresh/` with `{"refresh": "<refresh_token>"}`
* **Verify Token:** `POST /api/v1/auth/token/verify/` with `{"token": "<access_token>"}`

Attach the access token to protected endpoints using the `Authorization` header:

```http
Authorization: Bearer <access_token>
```

### 3. Retrieve Current Authenticated User

`GET /api/v1/accounts/users/me/`

---

## Production Deployment Checklist

When deploying with `DJANGO_ENV=production` or `DJANGO_DEBUG=False`:

1. Set a strong, unique `DJANGO_SECRET_KEY` (50+ characters) and restrict `DJANGO_ALLOWED_HOSTS` to your production domain(s).
2. Configure `CORS_ALLOWED_ORIGINS` to your production frontend origin(s).
3. Terminate TLS at your reverse proxy / load balancer and forward `X-Forwarded-Proto: https` (required because `SECURE_SSL_REDIRECT = True` and `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")` are enabled when `DEBUG=False`).
4. Ensure static assets collected via `collectstatic` (`STATIC_ROOT = BASE_DIR / "staticfiles"`) are served by Nginx, WhiteNoise, or a CDN.
5. Commit all generated `migrations/` files to Git and run `python manage.py migrate` as part of your release pipeline.

---

## Troubleshooting

* **`ModuleNotFoundError: No module named '<package>'` in Docker:** Add the dependency to `backend/requirements.txt` and rebuild without cache:
  ```bash
  docker compose build --no-cache web worker
  docker compose up -d web worker
  ```
* **`ValueError: Dependency on app with no migrations: accounts`:** Run `makemigrations` across all local apps (`organizations accounts catalog inventory orders reporting`) before running `migrate`.
* **`ProgrammingError: relation "accounts_user" does not exist`:** Apply migrations against the active `DATABASES["default"]` instance (`docker compose exec web python manage.py migrate`).
* **CORS Errors from Frontend (`http://localhost:5173`):** Ensure `django-cors-headers` is installed, `"corsheaders"` is listed in `INSTALLED_APPS`, `"corsheaders.middleware.CorsMiddleware"` is placed directly above `CommonMiddleware`, and `http://localhost:5173` is included in `CORS_ALLOWED_ORIGINS`.
* **Gunicorn Control Server Permission Error (`[Errno 13] Permission denied`):** Pass `--control-socket /tmp/gunicorn.sock` (or set `GUNICORN_CMD_ARGS="--control-socket /tmp/gunicorn.sock"`) in your container runtime configuration.

---

## License

This project is licensed under the MIT License. See the `LICENSE` file for details.