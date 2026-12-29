# Gate I Capacity Benchmark, 6-Journey UAT & Verification Report (`T-I01`)

**Report Date:** 2026-12-29  
**Baseline:** `E:\edtech-platform\` (`main`), PostgreSQL 18.6 isolated port `5433`, non-owner runtime role `edtech_app` (`rolbypassrls = false`)

---

## 1. Automated 6-Journey Commercial UAT Results (`test_i02_six_journey_uat.py`)

Executed end-to-end against real PostgreSQL 18 (`edtech_platform_test`) with `FORCE ROW LEVEL SECURITY` active (`49/49` backend pytest suite passed):

| Journey | Scope Verified | Result |
| :--- | :--- | :---: |
| **Journey 1 — Platform Provisioning & MFA** | Platform Ops creates institute + branch + owner invite -> Owner accepts invite -> TOTP MFA setup & confirm -> Second branch created | **PASSED** |
| **Journey 2 — Admissions, Academics, Scheduling & Attendance** | Enquiry -> Student admission -> Guardian link & Institute verification -> Academic Year/Subject/Course/Classroom/Batch/Teacher Assignment -> Overlapping session rejected (`409`) -> Teacher starts session -> 90s rotating QR scan -> Register marked & finalized | **PASSED** |
| **Journey 3 — Manual INR Fee Ledger & Reversals** | Teacher finance read denied (`403`) -> Accountant creates fee plan, student agreement, fixed concession -> Owner approves -> Partial manual UPI payment + immutable non-GST receipt -> Idempotent compensating reversal restores exact `45000.00` INR balance | **PASSED** |
| **Journey 4 — Private Files, Quarantine, Timed Exam & Controlled Results** | Private PDF upload stays `QUARANTINED` (`403` download) -> Owner approves (`CLEAN`) -> Published batch resource downloaded by student -> Question Bank + Published Exam -> Timed student attempt (zero `correct_answer` leakage) -> Teacher denied publish (`403`) -> Owner publishes -> Verified Guardian views result | **PASSED** |
| **Journey 5 — LiveKit Interactive Classroom & Attendance Sync** | ONLINE `ClassSession` -> `LiveRoom` scheduled & started -> Guardian live join denied (`403`) -> Student receives opaque PII-free `m_` HS256 JWT (`roomRecord: false`) -> Signed raw-body webhooks record 45m/60m presence -> Reconciled to `DRAFT` register (`PRESENT`) leaving finalization to teacher | **PASSED** |
| **Journey 6 — Cross-Tenant Isolation, Revocation & SupportGrant** | Institute B denied Institute A branches, files, receipts, exams & live rooms (`403`/`404`) -> Guardian link revocation immediately blocks academic result access (`403`) -> Audited 30-min `SupportGrant` grants scoped read-only branch visibility and immediately fails closed (`403`) on revocation -> Outside tenant context `InstituteMembership.objects.count() == 0` | **PASSED** |

---

## 2. Local API & PostgreSQL 18 Capacity Benchmark (`scripts/gate_i_capacity_benchmark.py`)

> **Honesty Boundary:** Measured locally on a **single-process Windows Django `runserver`** + isolated PostgreSQL 18.6 (`127.0.0.1:5433`, `edtech_app`) with `concurrency=6`. Multi-worker staging capacity testing (`500` concurrent users / `100` rps / `100` simultaneous exam submits across Gunicorn + PgBouncer + Valkey + external LiveKit SFU `lk load-test`) remains **NOT RUN** locally and is a mandatory pre-launch staging gate.

| Scenario | Requests | 2xx / 4xx / 5xx | Throughput | `p50` | `p95` | `p99` | Gate I Target (`p95`) | Local Result |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Deep Readiness Probe (`/health/ready`)** | 1 | `1 / 0 / 0` | — | `73.31 ms` | — | — | `rls_role_safe=true` | **PASS** |
| **Authenticated Read Mix** (`/me`, `/sessions`, `/finance/overview`, `/exams`, `/live-classes/rooms`, `/reports/enrollment`) | 120 | `120 / 0 / 0` | `28.42 req/s` | `185.92 ms` | **`341.06 ms`** | `483.10 ms` | `<= 500 ms` | **PASS** |
| **Transactional PG18 RLS Writes** (`/live-classes/rooms/{id}/join-token`: row-lock + HS256 JWT + append-only `LiveJoinGrant` + `AuditEvent`) | 60 | `60 / 0 / 0` | `15.31 req/s` | `321.83 ms` | **`729.87 ms`** | `927.96 ms` | `<= 800 ms` | **PASS** |
| **Signed LiveKit Webhook Burst** (`/api/v1/webhooks/livekit`: raw-body HS256 + SHA-256 + global append-only dedupe incl. 20% duplicate replays) | 60 | `60 / 0 / 0` | `40.93 req/s` | `124.81 ms` | **`239.62 ms`** | `243.71 ms` | `<= 250 ms` | **PASS** |
| **LiveKit 4×100 Control-Plane Crypto/Merge Harness** (`scripts/livekit_pilot_load_check.py`) | 400 | `400 / 0 / 0` | `4,598 ops/s` | `0.048 ms` | **`0.108 ms`** | `0.120 ms` | `0` errors | **PASS (Control Plane Only)** |

---

## 3. Timed Backup/Restore Drill & Clean-DB Fresh Migration Evidence

- **Pre-Gate I Logical Backup (`pre_gate_i_dev.dump`):** `1,084,704` bytes, `1,959` TOC entries, `dump_sec = 1.417 s`, SHA-256 `b7c06be79a79a0e2922a3f3edbcebfe7066f8f8e8a94c1a8abad4cbc5c277108`.
- **Isolated Full Restore (`edtech_platform_restore_i`):** **`14.061 s`** measured local logical RTO; verified `15` institutes, `30` branches, `10` manual payments, `2` exams, `2` live rooms, `93` RLS-forced tables, `173` composite FKs, `23` append-only triggers, and `edtech_app` fail-closed `0` rows without context.
- **Clean-DB Fresh Migration Audit (`edtech_platform_migcheck_i`):** Migrated cleanly from empty DB (`41` migrations, exit `0`) -> verified `93` RLS-forced tables, `173` composite FKs, `23` append-only triggers, `rolbypassrls = false`, fail-closed `0` rows, cleanly dropped.
