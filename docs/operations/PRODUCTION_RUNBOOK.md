# Production Deployment, Monitoring, Incident Response & Recovery Runbook (Gate I)

**Document Version:** 1.0 (Gate I Commercial Operations Runbook)  
**Target Platform:** **Tri - Edu** (`edtech-platform`) — Modular Django 5.2 LTS + Next.js 16 + Expo SDK 58 + PostgreSQL 18 + Valkey 8 + S3/ClamAV + LiveKit SFU  
**Scope:** Operational procedures for staging and production environments (no remote infrastructure has been provisioned without owner approval).

---

## 1. Production Topology & Mandatory Fail-Closed Configuration

Production startup (`DJANGO_SETTINGS_MODULE=config.settings.production`) **fails closed** (`ImproperlyConfigured`) unless every critical security control is explicitly provisioned:

| Variable / Subsystem | Required Production Value | Fail-Closed Behavior if Missing/Unsafe |
| :--- | :--- | :--- |
| `DJANGO_SECRET_KEY` | Random `>= 50` chars, no `dev-only` substring | Process refuses to boot |
| `DJANGO_ALLOWED_HOSTS` | Explicit hostnames (never `*`) | Process refuses to boot |
| `DATABASE_APP_USER` (`edtech_app`) | Non-owner PostgreSQL 18 role (`NOSUPERUSER NOBYPASSRLS`) | `/health/ready` returns `503` (`rls_role_safe: false`) |
| `DATABASE_MIGRATOR_USER` (`edtech_migrator`) | Schema owner used strictly in CI/migration jobs | Never exposed to API/Celery runtime |
| `VALKEY_URL` | TLS `rediss://` Valkey 8 cluster (cache, throttles, Celery) | Process refuses to boot |
| `PRIVATE_STORAGE_BACKEND` + `PRIVATE_S3_BUCKET` | `s3` + private non-public S3-compatible bucket (IAM least-privilege) | Process refuses to boot |
| `FILE_SCANNER_BACKEND` + `CLAMAV_HOST` | `clamav` + reachable ClamAV daemon | Process refuses to boot (no fake auto-clean) |
| `LIVEKIT_ENABLED` + `LIVEKIT_MODE` + `LIVEKIT_URL` + `LIVEKIT_PUBLIC_WS_URL` + `LIVEKIT_API_KEY/SECRET` | `livekit_server`, internal Twirp URL, TLS `wss://` public URL, non-default `>=32`-char secret | Process refuses to boot |
| `AUTH_COOKIE_SECURE` / `SECURE_SSL_REDIRECT` / HSTS | Enforced `True` (`HSTS = 31536000s`, `preload`) | Hardcoded in `production.py` |
| `EXPOSE_OPENAPI_SCHEMA` | `False` | Disabled in production |

---

## 2. Zero-Downtime Deployment & Dual-Role Migration Runbook

1. **Pre-Deploy Snapshot:** Trigger a verified PostgreSQL 18 logical backup + WAL checkpoint before schema changes.
2. **Preflight Check (CI/Release Job):**
   ```bash
   DJANGO_SETTINGS_MODULE=config.settings.production DJANGO_DB_ROLE=migrator \
     python manage.py check --deploy
   DJANGO_SETTINGS_MODULE=config.settings.production DJANGO_DB_ROLE=migrator \
     python manage.py migrate --plan
   ```
3. **Apply Backward-Compatible Migrations (Migrator Role Only):**
   ```bash
   DJANGO_SETTINGS_MODULE=config.settings.production DJANGO_DB_ROLE=migrator \
     python manage.py migrate --noinput
   ```
   Verify every new tenant-owned table enforces `FORCE ROW LEVEL SECURITY` (`relrowsecurity = true AND relforcerowsecurity = true`) and `edtech_app` lacks `UPDATE`/`DELETE` on append-only tables.
4. **Roll Out Stateless Services:**
   - Roll Django Gunicorn/Uvicorn pods (`DJANGO_DB_ROLE=app`) with PgBouncer transaction pooling (`SET LOCAL` RLS GUCs cleared per transaction + `TenantRlsCleanupMiddleware`).
   - Roll Celery workers + Beat (handling notification outbox retries & ClamAV scan queue).
   - Roll Next.js 16 web server (`BACKEND_INTERNAL_URL` pointing to internal Django service).
5. **Post-Deploy Smoke Verification:**
   - Confirm `GET /health/live` -> `200 {"status": "ok"}`.
   - Confirm `GET /health/ready` -> `200 {"status": "ready", "database": "connected", "rls_role_safe": true}`.
   - Confirm security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` on `/api/v1/`).

---

## 3. Service Level Indicators (SLIs), Monitoring & Alerting

| Signal | Target SLI | Warning Alert | Critical Page |
| :--- | :--- | :--- | :--- |
| **API Availability (`2xx/3xx/4xx` vs `5xx`)** | `>= 99.9%` | `> 0.5%` 5xx over 5m | `> 2.0%` 5xx over 2m |
| **Authenticated Read Latency (`p95`)** | `<= 500 ms` | `> 400 ms` over 5m | `> 1,000 ms` over 5m |
| **Transactional Write Latency (`p95`)** | `<= 800 ms` | `> 650 ms` over 5m | `> 1,500 ms` over 5m |
| **Readiness Probe (`/health/ready`)** | `100%` `rls_role_safe=true` | 1 pod failing | `rls_role_safe=false` (Immediate Sev-1 halt!) |
| **PostgreSQL 18 Connections & Locks** | `< 75%` pool, `0` deadlocks | `> 80%` pool | Deadlocks or `> 95%` pool |
| **Notification Outbox Backlog** | `< 50` pending > 2m | `> 100` pending or `FAILED` spike | `> 500` pending or worker down |
| **LiveKit Webhook Rejections (`401`)** | `0` from legitimate SFU | `> 5/min` (check clock skew / secret) | Sustained `401` storm |
| **ClamAV Malware Rejections / Queue** | `0` scanner timeouts | Quarantine backlog > 10m | ClamAV unreachable (uploads stay fail-closed) |

---

## 4. Backup, PITR & Verified Recovery Procedure

### Local Measured Baseline (2026-12-29 Isolated PG18 Port 5433 Drill)
- **Dump Artifact:** `.local/backups/pre_gate_i_dev.dump` (`1,084,704` bytes, `1,959` TOC entries, SHA-256 `b7c06be79a79a0e2922a3f3edbcebfe7066f8f8e8a94c1a8abad4cbc5c277108`).
- **Measured Backup Time:** `1.417 s` (`pg_dump -U postgres -Fc`, using `BYPASSRLS` backup role so zero RLS-protected rows are silently omitted).
- **Measured Full Isolated Restore Time (Local Logical RTO):** **`14.061 s`** into clean `edtech_platform_restore_i`, verifying `93` RLS-forced tables, `173` composite FKs, `23` append-only triggers, and fail-closed `edtech_app` (`0` rows without context).

### Production Backup & PITR Standard
- **Continuous WAL Archiving (PITR):** Managed PostgreSQL 18 WAL shipping to encrypted object storage (`RPO <= 5 minutes`, `RTO <= 30 minutes` target for commercial launch).
- **Daily Encrypted Logical Dump:** Automated `pg_dump -Fc` using a dedicated `BYPASSRLS` backup-only credential stored in Secrets Manager, checksummed (SHA-256), and restored monthly into an ephemeral staging DB to prove recoverability.
- **S3 Object Versioning:** Enable bucket versioning + Object Lock / lifecycle rules on private learning materials & future receipts/exports.

---

## 5. Incident Response & Emergency Rollback Playbooks

### Playbook A — Suspected Tenant Compromise or Misbehavior
1. Platform Super Admin suspends the affected institute via `POST /api/v1/platform/institutes/{id}/suspend` with explicit incident reason.
2. Backend atomically revokes ALL active `AuthSession`s for that institute AND immediately terminates active `LIVE` LiveKit rooms (`RemoveParticipant` + `DeleteRoom`) and writes an immutable `AuditEvent`.
3. Never grant unlogged DB shell access; use time-limited (`<= 4h`), ticket-linked read-only `SupportGrant`s for post-incident review.

### Playbook B — Compromised JWT Signing Key or LiveKit Webhook Secret
1. Rotate `DJANGO_SECRET_KEY` (forces global re-authentication) and/or `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` in Secrets Manager and redeploy API + LiveKit SFU simultaneously.
2. Execute `AuthSession.objects.filter(revoked_at__isnull=True).update(revoked_at=now, revoked_reason="emergency_key_rotation")` if user sessions are suspected compromised.

### Playbook C — Application Release Rollback
1. Roll stateless Django & Next.js containers back to the previous immutable image tag.
2. Because migrations follow expand-and-contract discipline (additive migrations only in rolling deploys), rollbacks do NOT run destructive down-migrations.
3. If data corruption occurred (e.g., bad manual script), halt API writes, restore PostgreSQL PITR to the exact timestamp prior to the incident, verify row counts & RLS posture, and re-open traffic.
