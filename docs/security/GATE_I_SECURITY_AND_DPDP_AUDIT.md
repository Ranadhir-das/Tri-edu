# Gate I Security Hardening & India DPDP Technical Readiness Audit

**Document Version:** 1.0 (Gate I Security & Privacy Review Pack)  
**Last Updated:** 2026-12-29  
**Legal Caveat:** Technical engineering controls below are implemented and verified in automated tests. Formal legal compliance with India's Digital Personal Data Protection (DPDP) Act, 2023 and applicable rules requires review and written sign-off by qualified legal counsel prior to commercial launch.

---

## 1. OWASP API Security Top 10 (2023) Verification Matrix

| OWASP Risk | Platform Defense-in-Depth Controls | Automated Verification Evidence | Status |
| :--- | :--- | :--- | :--- |
| **API1: Broken Object Level Authorization (BOLA/IDOR)** | Server-derived `active_membership` context (never trusts client `X-Institute-ID` override); scoped domain services; 173 composite tenant FKs; 93 PostgreSQL 18 `FORCE ROW LEVEL SECURITY` tables enforced against non-owner `edtech_app` (`NOBYPASSRLS`) | `test_security_and_rls.py`, `test_h01_live_classes.py`, `test_i02_six_journey_uat.py` (Journey 6 cross-tenant denials across every module) | **VERIFIED** |
| **API2: Broken Authentication** | Argon2id password hashing; HttpOnly + SameSite cookies + CSRF on Web (zero `localStorage` tokens); short-lived access JWT + rotating refresh tokens in `expo-secure-store` with full-family replay revocation on Mobile; TOTP MFA + recovery codes for privileged accounts; auth rate limiting | `test_health_and_auth.py`, `test_security_and_rls.py`, `auth_and_deeplink.test.ts`, Playwright `localStorage.length === 0` assertions | **VERIFIED** |
| **API3: Broken Object Property Level Authorization** | Dedicated student/guardian serializers strip `correct_answer`, `private_grader_notes`, `private_examiner_notes`, unpublished marks, and financial admin data; `LiveJoinGrant` uses opaque `m_<uuid>` identities (zero email/phone PII) | `test_g02_assignments.py`, `test_g03_g04_assessments_results.py`, `test_h01_live_classes.py`, `gate-g.spec.ts` | **VERIFIED** |
| **API4: Unrestricted Resource Consumption** | Server-side pagination caps (`page_size <= 100`); CSV bulk import size & row limits; 25 MB upload limit + zip-bomb expansion guard; `max_participants` cap on LiveRooms; DRF throttles; bounded local benchmark | `test_f01_admissions.py`, `test_g01_storage_and_resources.py`, `gate_i_capacity_benchmark.py` | **VERIFIED (Local)** *(Staging Valkey distributed throttle pending)* |
| **API5: Broken Function Level Authorization** | Default-deny permission codenames (`PERMISSION_CATALOG`), non-delegatable custom-role privilege ceiling, separate `assessments.result.publish`, `lms.file.approve_quarantine`, `finance.*`, `live.session.host`, explicit Guardian `403` live join & homework submission blocks | `test_security_and_rls.py`, `test_f05_billing.py`, `test_g03_g04_assessments_results.py`, `test_h01_live_classes.py`, `test_i02_six_journey_uat.py` | **VERIFIED** |
| **API6: Unrestricted Access to Sensitive Business Flows** | Idempotency keys on manual payments, homework submissions, exam submissions, attendance sync, and outbox events; DB row locking (`SELECT FOR UPDATE`) on batch capacity, fee balances, active exam attempts, and live rooms; immutable append-only PG triggers (`23` tables) | `test_f05_billing.py`, `test_g03_g04_assessments_results.py`, `test_h01_live_classes.py`, clean-DB `edtech_platform_migcheck_i` | **VERIFIED** |
| **API7: Server Side Request Forgery (SSRF)** | External links validated strictly (`http`/`https`, no private/metadata hosts); LiveKit `HttpLiveKitControlAdapter` uses server-configured `LIVEKIT_URL` only (never user-supplied URLs); zero client-controlled server fetches | `test_g01_storage_and_resources.py`, `bandit` (`0` findings), `livekit_adapter.py` | **VERIFIED** |
| **API8: Security Misconfiguration** | Production settings (`production.py`) fail closed on weak `SECRET_KEY`, missing `VALKEY_URL`, wildcard `ALLOWED_HOSTS`, `local` storage, non-`clamav` scanner, `local_simulation` LiveKit, non-`wss://` WS URL, or default LiveKit secret; `SecurityHeadersMiddleware` sets CSP, `no-store`, `nosniff`, `DENY`, `Permissions-Policy`; `/health/ready` asserts `rls_role_safe` | `test_i01_security_and_readiness.py` (all 8 unsafe prod overrides verified failing closed + live header & readiness checks) | **VERIFIED** |
| **API9: Improper Inventory Management** | Single versioned `/api/v1/` namespace; OpenAPI 3.1 schema validated with `--validate --fail-on-warn` (`0` warnings) & zero placeholder endpoints; `EXPOSE_OPENAPI_SCHEMA = False` in production | `manage.py spectacular --validate --fail-on-warn`, `packages/api-client/openapi.yaml` | **VERIFIED** |
| **API10: Unsafe Consumption of APIs** | LiveKit inbound webhooks require raw-body HS256 JWT + constant-time `hmac.compare_digest` SHA-256 verification and global append-only `event_id` deduplication; zero unverified third-party payment webhooks (deferred to Gate J) | `test_h01_live_classes.py` (forged, tampered, missing, and replayed webhooks tested) | **VERIFIED** |

---

## 2. India DPDP Act Technical Controls vs. Mandatory Legal Counsel Checklist

### Implemented & Verified Technical Controls
1. **Data Minimization:** Student profiles store only educationally necessary fields (no Aadhaar/government IDs, no biometric data, no continuous GPS tracking, no camera/gaze/microphone exam surveillance).
2. **Verifiable Guardian Linkage:** Students cannot self-approve guardian links; guardians cannot claim arbitrary students; institute-verified `GuardianRelationship` supports effective dates, restriction flags, and immediate online API access revocation.
3. **Lock-Screen Privacy Redaction:** Outbox notifications strip marks, INR fee balances, emails, and phone numbers from `push_safe_body`.
4. **Live Classroom Identity Minimization:** LiveKit JWT `sub` uses strictly opaque `m_<membership_uuid_hex>` identifiers (zero student email or phone).
5. **Retention Registry & Non-Destructive Anonymization Readiness:** Implemented in `modules/identity/retention.py` and `manage.py check_retention_readiness` (dry-run by default; ephemeral auth session hygiene `>90d` verified; audit, financial, and academic history never hard-deleted; student PII anonymization dry-run plan preserves referential/financial integrity).
6. **Structured Log Redaction:** Verified in `test_i01_security_and_readiness.py` that passwords, Bearer tokens, refresh tokens, TOTP secrets, recovery codes, and LiveKit secrets are redacted before JSON log emission.

### Mandatory Legal & Governance Sign-Off Items (Pending Before Commercial Launch — `T-I02`)
- [ ] **DPDP Privacy Notice & Consent Language:** Qualified legal counsel drafts & approves institute-facing and parent/student-facing privacy notices (including verifiable parental consent wording for minors under 18 under DPDP Act Section 9).
- [ ] **Data Fiduciary vs. Data Processor Agreement (DPA):** Counsel finalizes the B2B SaaS MSA/DPA allocating Data Fiduciary responsibilities between the coaching institute and platform operator.
- [ ] **Statutory Retention Schedule Confirmation:** Counsel confirms exact retention periods for Indian educational records and financial receipts (currently configured as 7–8 years non-hard-delete policy) and authorizes enabling automated student PII anonymization execution after legal-hold checks.
- [ ] **Data Grievance Officer & Breach Notification SLA:** Designate named Grievance Officer contact details in UI/privacy notice and finalize CERT-In / DPDP Board breach-notification runbook timelines.
- [ ] **Non-GST vs. GST Billing Classification:** Confirm coaching institute receipt wording and tax invoicing requirements with tax/legal advisor before onboarding paying SaaS tenants.
