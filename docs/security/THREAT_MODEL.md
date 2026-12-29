# Security Threat Model & Mandatory Verification Matrix (Gate C Finalized)

**Document Status:** Finalized Gate C Security Contract  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 9) & Gate E5 Security Suite

> **Honesty Principle:** No software system can truthfully claim foolproof security or absolute cheating prevention. This threat model documents concrete attack paths, layered technical controls, measurable test proofs, and residual operational limitations.

---

## 1. Threat Register & Controls

| ID | Threat Scenario | Layered Controls | Gate & Mandatory Proof Test |
| :--- | :--- | :--- | :--- |
| **TM-01** | Cross-tenant IDOR/BOLA (Institute A accesses Institute B via path, query, body, or guessed UUID) | Verified server `active_membership` context; scoped selectors; composite tenant FKs; PostgreSQL `FORCE ROW LEVEL SECURITY` via non-owner `edtech_app` | **Gate E5 (`#1, #10, #11, #16`)** — Cross-institute API denial, direct ORM RLS fail-closed test, connection-reuse isolation test |
| **TM-02** | Branch Manager reads/writes unauthorized branch | `BranchScope` enforced in policies & selectors on every branch/staff query and mutation | **Gate E5 (`#2`)** — Branch 1 manager denied Branch 2 read/write (`403`) |
| **TM-03** | Vertical escalation (Teacher → Admin; Student → Teacher; Custom Role → Owner) | Endpoint + service permission codenames; non-delegatable permission ceiling (`is_delegatable_to_custom_role`); actor cannot grant permissions they do not possess | **Gate E5 (`#3, #4, #9`)** — Teacher/Student admin denial + custom role escalation rejection (`400`/`403`) |
| **TM-04** | Guardian spoofing / unverified or unrelated child access | `GuardianRelationship` requires `status='VERIFIED'`, non-restricted, active effective dates; students cannot create/approve guardian links | **Gate E5 (`#5, #6`)** — Unrelated guardian & `PENDING_VERIFICATION` guardian denied (`403`/empty) |
| **TM-05** | Suspended institute or revoked membership retains access | Live status check on `institute.status == ACTIVE` and `membership.status == ACTIVE` on every request & refresh | **Gate E5 (`#7, #8`)** — Suspended institute & revoked membership immediately rejected (`403`) |
| **TM-06** | Web CSRF or XSS token theft | Web tokens ONLY in `HttpOnly; SameSite=Lax` cookies (`Secure` in prod) via same-origin proxy; CSRF enforced on unsafe methods; zero `localStorage` tokens | **Gate E5 (`#14`)** — Cookie flags assertion + missing/invalid CSRF rejected (`403`) |
| **TM-07** | Mobile token theft, expired token, or refresh-token replay | Short-lived access JWT + rotating refresh token stored in `expo-secure-store`; replay of rotated refresh token immediately revokes full `family_id` session chain | **Gate E5 (`#12, #13`)** — Expired/revoked token rejected (`401`) + refresh reuse revokes entire family |
| **TM-08** | Platform support operator silently browses tenant academic data | Platform Ops has zero default tenant data access; requires approved, reasoned, read-only `SupportGrant` (≤ 4h), audited & revocable | **Gate E5 (`#15`)** — Support grant scope, expiry, revocation & audit trail tests |
| **TM-09** | Sensitive secrets/tokens/passwords leaked in logs or crash reports | Structured JSON redaction filter strips passwords, tokens, cookies, Authorization headers, TOTP secrets & recovery codes | **Gate E5 (`#17`)** — Log-capture test asserting sensitive fields are redacted |
| **TM-10** | Unauthorized access to protected exports, files, or media contracts | Export endpoint enforces tenant + role permission + audit log; Gate G/H enforce private S3 presigned URLs & LiveKit room tokens | **Gate E5 (`#18`)** — Unauthorized user denied protected audit export (`403`); file/media contracts deferred to Gate G/H |
| **TM-11** | Exam answer leakage, timer manipulation, or manual fee ledger tampering *(Gates F/G)* | Frozen `ExamVersion`, stripped answers before publish, server clock, fixed decimal/minor units, row locks, compensating reversals | **Gates F & G** — Marked `NOT RUN / Deferred` in Gate E5 (never faked) |
| **TM-12** | LiveKit room intrusion, forged webhooks, or offline shared-device exposure *(Gates G/H)* | Raw-body HMAC/JWT webhook verification, short-lived tokens, active kick, partitioned offline cache wiped on logout/revocation (residual risk documented: offline revocation cannot be instantaneous) | **Gates G & H** — Marked `NOT RUN / Deferred` in Gate E5 |

---

## 2. Known Residual Risks & Legal Caveats
- **Offline Revocation Latency (Gate G):** Cached mobile resources on an offline device cannot be revoked until connectivity resumes or local cache TTL expires.
- **Children's Privacy / Indian DPDP Compliance:** Technical data minimization, guardian verification, audit logging, and non-invasive assessment controls are engineered in, but formal legal compliance with India's DPDP Act and commencement rules requires qualified legal counsel review before commercial launch.
- **No Brute-Force Bypass:** Rate limiting uses Valkey in Docker/staging/production and a local Django cache fallback when Valkey is absent locally (clearly noted as single-process local dev limitation only).
