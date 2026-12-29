# QA, Security Testing & Capacity Strategy (Gate C Finalized)

**Document Status:** Finalized Gate C Test Strategy  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 11) & Gate E5 Verification Criteria

---

## 1. Real PostgreSQL 18 Testing Rule (No SQLite Substitutions)

All backend unit, integration, constraint, concurrency, and security tests execute exclusively against **real PostgreSQL 18** (`127.0.0.1:5433`, database `edtech_platform_test`) using the **non-owner runtime role `edtech_app` (`NOBYPASSRLS`)**, with migrations executed by `edtech_migrator`. SQLite is strictly prohibited as a substitute because it lacks `FORCE ROW LEVEL SECURITY`, `CITEXT`, `INET`, partial unique indexes, and PostgreSQL row locking.

---

## 2. Gate E5 Mandatory Verification Suite

### 2.1 Mandatory 18 Security Tests (`backend/tests/security/`)
1. Institute A cannot read/modify Institute B data (API + direct RLS verification).
2. Branch manager cannot access an unauthorized branch.
3. Teacher cannot invoke institute-administrator operations.
4. Student cannot invoke teacher operations.
5. Guardian cannot access an unrelated student.
6. Unverified guardian relationship (`PENDING_VERIFICATION`) grants zero academic access.
7. Suspended institute is denied protected functionality immediately.
8. Revoked/deactivated membership cannot access protected endpoints or refresh tokens.
9. Custom roles cannot escalate privileges beyond caller permissions or non-delegatable ceiling.
10. Changing resource UUIDs in path/body cannot bypass object permissions.
11. Client-supplied tenant headers/IDs (`X-Institute-ID`) cannot override server-verified membership context.
12. Expired or revoked access/refresh tokens are denied (`401`).
13. Refresh-token reuse revokes the entire `family_id` session chain immediately.
14. Web CSRF protection rejects unsafe requests lacking valid CSRF token (`403`), and auth cookies carry `HttpOnly` + `SameSite=Lax`.
15. Platform support access (`SupportGrant`) is time-limited (≤ 4h), reasoned, read-only by default, revocable, and audited.
16. Tenant context (`app.current_institute_id`) does not leak across consecutive requests/connections on pooled DB connections or background tasks.
17. Sensitive values (passwords, refresh tokens, TOTP secrets, recovery codes, cookies) are redacted from application logs.
18. Unauthorized users are denied protected audit exports (`403`); future file/media S3 & LiveKit contract tests explicitly recorded as `NOT RUN (Deferred to Gate G/H)`.

### 2.2 Functional 18-Step End-to-End Journey (Backend Integration + Live Browser Playwright)
Verifies full lifecycle from Platform Operator login → Institute A creation + plan + branch + owner invite → Owner acceptance + MFA + login → Branch 2 creation + Teacher invite → Teacher acceptance + login + authorized view + admin denial (`403`) → Institute B creation + cross-institute denial → Logout/session revocation → Persistence across server restart.

---

## 3. Pilot Capacity & Availability Benchmark Plan (Gate H / Gate I — Provisional Assumptions)
- **Registered Target:** 1,000–10,000 students.
- **Provisional Synthetic Load Assumptions (Measured in Gate H/I, Not Claimed Before Measurement):** 500 concurrent non-media users; 100 API req/s sustained (15 min); 200 req/s burst (60s); 100 simultaneous quiz submissions in one window; four 100-participant live classrooms (400 media participants).
- **Provisional Latency & Recovery Targets:** API p95 read ≤ 500ms, write ≤ 800ms (excluding uploads/media/external services), < 1% unexpected errors, zero scope leakage; 99.9% post-pilot availability; provisional RPO ≤ 24h, RTO ≤ 4h (evaluate tighter finance/exam PITR prior to launch).

---

## 4. Mandatory Quality & Security Gates
- Backend: `manage.py check`, `manage.py makemigrations --check --dry-run`, `pytest`, `ruff check`, `mypy`, `pip-audit`, `bandit`.
- Contracts: `drf-spectacular --validate` + `openapi-typescript` drift check.
- Web: `eslint`, `tsc --noEmit`, `vitest`, `next build`, Playwright E2E + keyboard/a11y assertions.
- Mobile: `tsc --noEmit`, `jest`, Expo config check (and Android local build check where feasible; iOS runtime explicitly noted as requiring macOS/EAS Build).
- Reporting rule: Always report exact commands and separate `PASSED`, `FAILED`, `SKIPPED`, and `NOT RUN`. Never claim unexecuted tests passed.
