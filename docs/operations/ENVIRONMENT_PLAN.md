# Environment, Toolchain & Operations Plan (Gate C Finalized)

**Document Status:** Finalized Gate C/E1 Operations Plan  
**Dedicated Workspace:** `E:\edtech-platform\`

---

## 1. Local Isolation Strategy (Zero System-Wide Disruption)

To honor all workstation safety constraints (no Windows-wide Node uninstall/replace, no global env edits, no shared PostgreSQL 5432 config modification, no unauthorized Docker Desktop/WSL installation):

| Dependency | Isolated Project-Local Setup (`E:\edtech-platform\`, gitignored) | System-Wide Change? |
| :--- | :--- | :---: |
| **PostgreSQL 18.6** | Dedicated cluster at `.local/pgdata/` listening strictly on `127.0.0.1:5433` using existing `C:\Program Files\PostgreSQL\18\bin\` binaries; dual roles `edtech_migrator` + non-owner `edtech_app` (`NOBYPASSRLS`) | **NO** (shared port `5432` untouched) |
| **Node.js 24 LTS** | Portable `node-v24.24.0-win-x64` extracted into `.local/node/`; prepended to `PATH` strictly inside project scripts (`scripts/*.ps1`) | **NO** (system Node `v25.9.0` untouched) |
| **Python 3.14.4** | Dedicated venv at `backend/.venv/` with pinned `requirements.txt` / `requirements-dev.txt` lockfiles | **NO** |
| **Docker Compose & Valkey** | Full production-parity `infrastructure/docker/docker-compose.yml` (Postgres 18, Valkey 8, MinIO, Mailpit, LiveKit) provided for container-capable hosts/CI. Locally on this host (where Docker/WSL/Valkey are not installed), Django uses Valkey when `VALKEY_URL` is configured and falls back cleanly to Django `LocMemCache` / DB-backed auth throttles for single-process local dev (explicitly documented as local-only; production settings fail closed if `VALKEY_URL` is missing). | **NO** |
| **iOS Native Builds** | Windows host lacks Xcode/CocoaPods; iOS native binaries require **Expo EAS Build** (cloud macOS) or a macOS machine + authorized Apple Developer account (not provisioned without separate approval). | Documented limitation |

---

## 2. Verified Pinned Versions (Audited Live Dec 2026)

- **Backend (Python 3.14.4):** `Django==5.2.20` (LTS, EOL Apr 2028), `djangorestframework==3.18.3`, `drf-spectacular==0.30.0`, `djangorestframework-simplejwt==5.5.1`, `django-filter==26.2`, `django-cors-headers==4.9.0`, `psycopg[binary]==3.3.11`, `celery==5.7.0`, `redis==8.2.1`, `pyotp==2.12.5`, `argon2-cffi==25.1.0`, `pytest==9.2.0`, `pytest-django==4.14.0`, `factory-boy==3.3.3`, `ruff==0.17.8`, `mypy==2.5.0`, `pip-audit==2.10.1`, `bandit==1.9.4`.
- **Web (Node 24.24.0 LTS + pnpm 12.x):** `next==16.5.3`, `react==19.3.1`, `react-dom==19.3.1`, `tailwindcss==4.3.5`, `@tailwindcss/postcss==4.3.5`, `openapi-typescript==7.13.0`, `openapi-fetch==0.17.0`, `zod==4.6.7`, `lucide-react==1.96.0`, `@tanstack/react-query==5.109.0`, `vitest==5.1.2`, `@playwright/test==1.66.1`.
- **Mobile (Expo SDK 58):** `expo==58.1.5`, `expo-router==58.1.2`, `expo-secure-store==58.0.4` (compatible with Expo Development Builds on Android & iOS).

---

## 3. Remaining Optional System-Wide Prerequisites (Require Separate Owner Approval)
If you later want Docker Compose, `uv`, or native Android/iOS emulators on this host:
1. Enable WSL2 & install Docker Desktop (`wsl --install`, Docker Desktop installer — requires admin/reboot).
2. Install `uv` (`winget install astral-sh.uv`).
3. Create an Android AVD via Android SDK `avdmanager` / Android Studio for local Android Emulator testing.
4. Authorize an Apple Developer Program account + EAS Build login for iOS device builds.

---

## 4. Operations, Backup & Legal Review Readiness
- Production settings require explicit `DJANGO_SECRET_KEY`, `DATABASE_URL` (`edtech_app`), `DATABASE_MIGRATOR_URL` (`edtech_migrator`), `VALKEY_URL`, `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, and `DJANGO_DEBUG=false` (startup fails closed if invalid).
- **Local Pre-Migration Backup & Restoration Procedure (Isolated Port 5433 Cluster):**
  - Because all tenant-owned tables enforce `FORCE ROW LEVEL SECURITY` (even against table owner `edtech_migrator`), logical backups MUST run under a dedicated backup role with `BYPASSRLS` (isolated `postgres` on local port `5433`) so zero RLS-protected rows are silently omitted.
  - **Backup command:**
    ```powershell
    & "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -h 127.0.0.1 -p 5433 -U postgres -Fc -f E:\edtech-platform\.local\backups\pre_gate_f_dev.dump edtech_platform_dev
    & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --list E:\edtech-platform\.local\backups\pre_gate_f_dev.dump
    ```
  - **Restore command (into a clean recovery database or full rollback after stopping Django):**
    ```powershell
    & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -p 5433 -U postgres -d postgres -c "DROP DATABASE IF EXISTS edtech_platform_restore;" -c "CREATE DATABASE edtech_platform_restore OWNER edtech_migrator;"
    & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -p 5433 -U postgres -d edtech_platform_restore --no-owner --role=edtech_migrator E:\edtech-platform\.local\backups\pre_gate_f_dev.dump
    ```
  - Pre-Gate F backup verified: `.local/backups/pre_gate_f_dev.dump` (`165,006` bytes, `316` TOC entries, `pg_restore --list` exit `0`).
  - **Pre-Gate G Backup & Isolated Recovery Drill Verified (2026-12-29):**
    - Backup artifact: `.local/backups/pre_gate_g_dev.dump` (`619,557` bytes, `1,174` TOC items, SHA-256 `a676919ee1b07729a46821e84b9ceb56b6a40d403577678ac8c4cae035e4435e`).
    - Restored into isolated `edtech_platform_restore_g` (`pg_restore` exit `0`), verified restored counts (`9` institutes, `2` students, `4` payments, `55` RLS tables, `90` composite FKs, `8` triggers, `edtech_app` fail-closed `0` rows without context), and dropped `edtech_platform_restore_g` cleanly.
  - **Post-Gate G Clean-DB Fresh Migration Verified (2026-12-29):** Fresh `edtech_platform_migcheck_g` migrated from zero (`38` migrations, exit `0`) -> verified `87` RLS-forced tenant tables, `158` composite FKs, `20` append-only triggers, `edtech_app` `rolbypassrls=false`, fail-closed `0` rows across `assessments_exam`, `content_file_asset`, `assignments_submission`, then dropped cleanly.
  - **Pre-Gate H Backup & Isolated Recovery Drill Verified (2026-12-29):**
    - Backup artifact: `.local/backups/pre_gate_h_dev.dump` (`977,790` bytes, `1,795` TOC items, SHA-256 `e86d1b789933a29e9ccd405e884089ee883d72ddb7df6cad53b7c6802e7a68eb`).
    - Restored into isolated `edtech_platform_restore_h` (`pg_restore` exit `0`), verified restored counts (`13` institutes, `26` branches, `2` students, `2` exams, `87` RLS tables, `158` composite FKs, `20` triggers, `edtech_app` fail-closed `0` rows without context), and dropped `edtech_platform_restore_h` cleanly.
  - **Post-Gate H Clean-DB Fresh Migration Verified (2026-12-29):** Fresh `edtech_platform_migcheck_h` migrated from zero (`41` migrations, exit `0`) -> verified `93` RLS-forced tenant tables, `173` composite FKs, `23` append-only triggers, `edtech_app` `rolbypassrls=false`, fail-closed `0` rows across `live_classes_room`, `live_classes_join_grant`, `live_classes_moderation_event`, then dropped cleanly.
  - **Pre-Gate I Timed Backup & Recovery Drill Verified (2026-12-29):**
    - Backup artifact: `.local/backups/pre_gate_i_dev.dump` (`1,084,704` bytes, `1,959` TOC items, `dump_sec=1.417s`, SHA-256 `b7c06be79a79a0e2922a3f3edbcebfe7066f8f8e8a94c1a8abad4cbc5c277108`).
    - Restored into isolated `edtech_platform_restore_i` in **`14.061s`** (local logical RTO), verified counts (`15` institutes, `30` branches, `2` students, `10` payments, `2` exams, `2` live rooms, `93` RLS tables, `173` FKs, `23` triggers, fail-closed `edtech_app` `0` rows), then dropped cleanly.
  - **Post-Gate I Clean-DB Fresh Migration Verified (2026-12-29):** Fresh `edtech_platform_migcheck_i` migrated cleanly (`41` migrations, `93` RLS-forced tables, `173` composite FKs, `23` append-only triggers, `rolbypassrls=false`, fail-closed `0` rows), then dropped cleanly.
  - **LiveKit Host Audit (2026-12-29):** Neither `livekit-server` nor `docker` is installed locally; Docker Compose (`infrastructure/docker/docker-compose.yml`) now includes an optional `livekit` service (`livekit/livekit-server:latest`, ports `7880/7881`) for container-capable hosts, while local development runs transparently in `LOCAL_CONTRACT_SIMULATION` mode (with production failing closed unless `LIVEKIT_MODE='livekit_server'` and real TLS/API credentials are configured). See `docs/operations/LIVEKIT_LOAD_TEST_PLAN.md` for the 4×100 pilot capacity plan.
  - **Host Native Mobile Feasibility Audit (2026-12-29):** `JAVA_HOME=C:\Program Files\Java\jdk-17` (`17.0.12 LTS`), `ANDROID_HOME=D:\andrd`, `adb devices` = empty (`0` physical devices), `emulator -list-avds` = `NONE` (`0` AVDs configured), Windows host lacks macOS/Xcode/authorized EAS Build -> native Android & iOS runtimes remain honestly `NOT RUN` (`T-G06` `BLOCKED`).
- Backup/PITR restore drills and legal counsel review of Indian DPDP Act obligations are mandatory Gate I exit checks before any production launch.
