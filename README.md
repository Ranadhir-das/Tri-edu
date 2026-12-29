# EdTech Platform — Multi-Tenant Coaching ERP + LMS + Live Classroom (Gate E Foundation)

Temporary internal project name: `edtech-platform` (final commercial branding to be decided later).

## Architecture Overview
- **Backend (`backend/`):** Modular Django 5.2 LTS monolith + DRF 3.18 + PostgreSQL 18 (`edtech_migrator` owner vs. non-owner `edtech_app` with `NOBYPASSRLS` and `FORCE ROW LEVEL SECURITY`) + OpenAPI 3.1 (`drf-spectacular`) + Celery 5.7.
- **Web (`apps/web/`):** Next.js 16 + TypeScript + Tailwind CSS v4 + same-origin `/api/v1/*` proxy (HttpOnly cookies + CSRF; zero `localStorage` tokens) for Platform Super Admin, Institute Admin/Staff, and Teacher workspaces.
- **Mobile (`apps/mobile/`):** Shared Expo SDK 58 + React Native + Expo Router Development Build app with isolated Teacher, Student, and Guardian experiences, `expo-secure-store` credentials, rotating refresh tokens, and deep-link authorization guard.
- **Shared Packages (`packages/`):** `@edtech/design-tokens` (ink/navy, off-white canvas, white surfaces, restrained teal) and `@edtech/api-client` (OpenAPI-generated TypeScript types).

## Local Development Startup (Isolated — Zero System-Wide Changes)

1. **Activate project-local toolchain (Node 24.24.0 LTS + Python 3.14 venv):**
   ```powershell
   . .\scripts\dev-env.ps1
   ```
2. **Start isolated PostgreSQL 18.6 database (port 5433):**
   ```powershell
   .\scripts\start-dev-db.ps1
   ```
3. **Run database migrations (migrator role) and seed synthetic local dev accounts:**
   ```powershell
   cd backend
   $env:DJANGO_DB_ROLE = "migrator"
   python manage.py migrate
   $env:DJANGO_DB_ROLE = "app"
   python manage.py seed_demo_data --password "<ChooseLocalDevPassword10+Chars>"
   ```
   *(Synthetic demo accounts created: `platform.ops@demo.edtech.local`, `owner.a@demo.edtech.local`, `branch.a1@demo.edtech.local`, `teacher.a@demo.edtech.local`, `student.a1@demo.edtech.local`, `guardian.a1@demo.edtech.local`, `owner.b@demo.edtech.local`, `multi.role@demo.edtech.local` — strictly fictional.)*
4. **Start Django Backend API (`http://127.0.0.1:8000`):**
   ```powershell
   cd backend
   $env:DJANGO_DB_ROLE = "app"
   python manage.py runserver 127.0.0.1:8000
   ```
5. **Start Next.js Web Application (`http://127.0.0.1:3000`):**
   ```powershell
   pnpm dev:web
   ```
6. **Start Expo Mobile Dev Server (Development Build required for native modules):**
   ```powershell
   pnpm --filter @edtech/mobile start
   ```
   - Android local builds require an Android AVD or connected USB device (`ANDROID_HOME` + JDK 17).
   - iOS native builds require macOS/Xcode or authorized Expo EAS Build cloud runners + Apple Developer Program account (not possible natively on Windows).

## Key Local URLs
- **Web App:** `http://127.0.0.1:3000`
- **Backend API:** `http://127.0.0.1:8000/api/v1/`
- **OpenAPI Docs (Local Dev Only):** `http://127.0.0.1:8000/api/v1/docs` (Schema JSON/YAML: `http://127.0.0.1:8000/api/v1/schema`)
- **Health & Readiness:** `http://127.0.0.1:8000/health/live` & `http://127.0.0.1:8000/health/ready`

## Running Verification Suites
- **Backend (PostgreSQL 18 non-owner RLS + 18 security tests + 18-step E2E):** `cd backend; $env:DJANGO_DB_ROLE="app"; pytest -v --no-migrations`
- **Backend Static Checks:** `ruff check config modules tests`, `mypy config modules`, `bandit -r config modules -ll`, `pip-audit`
- **OpenAPI Contract Sync:** `.\scripts\export-openapi.ps1`
- **Web & Mobile Checks:** `pnpm typecheck`, `pnpm lint:web`, `pnpm test:web`, `pnpm test:mobile`, `pnpm build:web`, `pnpm test:e2e`
