# System Architecture Specification (Gate C Finalized)

**Document Status:** Finalized Gate C Technical Contract  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 5 & 8)  
**Architecture Style:** Modular Django 5.2 LTS Monolith + Typed Next.js / Expo Clients + PostgreSQL 18 (Non-Owner RLS) + Valkey/Celery + Private S3 + LiveKit

---

## 1. Modular Monolith Structure (`backend/modules/`)

Django is the single authoritative system of record for identity, tenancy, admissions, academics, attendance, content, assignments, assessments, live class entitlements, manual finance, notifications, reporting, and audit trails. No microservices or Kubernetes are introduced during MVP.

```text
backend/
├── config/                    # Split settings (base, development, test, production), urls, celery, wsgi/asgi
├── modules/
│   ├── common/                # UUIDv7/UUID base models, TenantScopedModel, RequestContext, RLS middleware, exceptions, logging redactor
│   ├── identity/              # Custom User, AuthSession, AccountInvitation, PasswordResetToken, MfaDevice, GuardianRelationship
│   ├── tenants/               # Institute, Branch, Permission, Role, RoleGrant, InstituteMembership, BranchScope, SaaSPlan, TenantSubscription, FeatureEntitlement, TenantSetting, SupportGrant
│   ├── audit/                 # Append-only AuditEvent + PG immutability trigger + scoped query API
│   ├── admissions/            # (Gate F) Enquiries, Admissions, Bulk Import Dry-Run, Student/Staff Profiles
│   ├── academics/             # (Gate F) AcademicYears, Courses, Subjects, Batches, TeacherAssignments, Enrollments, Timetable, ClassSessions
│   ├── attendance/            # (Gate F) StaffAttendance, ClassAttendance, QR CheckInEvidence, PresenceIntervals, Corrections
│   ├── billing/               # (Gate F) Manual FeePlans, Agreements, Invoices, Installments, Payments, Allocations, Receipts, Concessions, Reversals
│   ├── notifications/         # (Gate F) Notices, Notification inbox, OutboxEvent, DeviceRegistration, DeliveryAttempts
│   ├── reports/               # (Gate F) Authorized Reports & Tenant-Scoped ExportJobs
│   ├── content/               # (Gate G) Scoped Learning Resources, Private S3 Upload Intents, Downloads, Offline Revocation
│   ├── assignments/           # (Gate G) Homework Assignments, Submissions, Versions, Feedback
│   ├── assessments/           # (Gate G) QuestionBank, Versioned Exams, Attempts, Answers, Grading, ResultPublication
│   └── live_classes/          # (Gate H) LiveKit Room Tokens, Moderation, Signed Webhooks, Recordings (P1)
└── tests/                     # PostgreSQL 18 unit, integration, RLS, security & E2E suites
```

### Mandatory Internal Module Layering
Every domain module enforces strict separation:
- `models.py` — Database schema, composite tenant constraints, unique/check constraints, lifecycle enums.
- `selectors.py` — Read-only queries strictly parameterized by server-verified `RequestContext` (`ctx`).
- `services.py` — Atomic write use cases (`@transaction.atomic`), policy assertions, state transitions, immutable `AuditEvent` writes.
- `policies.py` — Pure, unit-testable RBAC + ABAC scope predicates.
- `serializers.py` & `views.py` — Thin DRF request/response adapters decorated with `drf-spectacular` OpenAPI contracts.

---

## 2. Defense-in-Depth Multi-Tenancy & PostgreSQL RLS Architecture

Tenant isolation is enforced across **five independent layers**:

1. **Verified Server-Side Tenant Context:** Authenticated active `InstituteMembership` is resolved from PostgreSQL (`auth_session.active_membership_id` or explicit `POST /api/v1/auth/select-membership`). Client-supplied tenant headers (`X-Institute-ID`, body `institute_id`) can **never** override verified server membership; mismatches fail closed (`403 tenant_access_denied`).
2. **Scoped Queries & Domain Services:** All selectors/services accept `ctx: RequestContext` and filter explicitly on `institute_id=ctx.institute_id` plus `branch_id` / `assigned` / `own` / `verified_guardian` scopes.
3. **Object-Level Authorization:** Policies verify object ownership, branch membership (`BranchScope`), active `TeacherAssignment`, active `Enrollment`, or `VERIFIED` `GuardianRelationship` before any read/write.
4. **Tenant-Consistent Database Relationships:** Parent tenant tables expose `UNIQUE (institute_id, id)` and child tables enforce composite `FOREIGN KEY (institute_id, parent_id)` so cross-tenant links are impossible at the PostgreSQL layer.
5. **PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`):**
   - **Dual DB Roles:** `edtech_migrator` owns tables and executes migrations exclusively; **`edtech_app`** is the runtime application role (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`).
   - **Fail-Closed Policy:** Tenant-owned tables enforce `FORCE ROW LEVEL SECURITY` with:
     `USING (institute_id = NULLIF(current_setting('app.current_institute_id', true), '')::uuid)`.
     When `app.current_institute_id` is unset or empty, PostgreSQL returns **0 rows** on reads and rejects writes (`InsufficientPrivilege`).
   - **Transaction-Local Context & Pool Safety:** Tenant context is applied strictly via `SET LOCAL app.current_institute_id = %s` inside an explicit transaction block (`ATOMIC_REQUESTS` / tenant transaction context manager) AND explicitly reset (`RESET app.current_institute_id`) on connection cleanup/teardown so pooled connections never leak context between requests.
   - **Background-Worker Isolation:** Every Celery task (`TenantTask`) receives an explicit `institute_id` parameter, opens an explicit DB transaction, binds `SET LOCAL app.current_institute_id`, verifies the institute is `ACTIVE`, and never inherits thread-local state.
   - **Verification Gate:** RLS protection is claimed active **only** after automated tests against PostgreSQL 18 using `edtech_app` prove fail-closed empty context, cross-tenant denial on direct ORM bypass, connection-reuse isolation, and worker isolation.

---

## 3. Authentication & Session Architecture

| Channel | Mechanism | Storage | CSRF / Reuse / Revocation |
| :--- | :--- | :--- | :--- |
| **Web (`apps/web`)** | Same-origin Next.js `/api/v1/*` proxy → Django session/JWT stored in `HttpOnly; SameSite=Lax` cookies (`Secure` in production) | Browser `HttpOnly` cookies ONLY (zero `localStorage`/`sessionStorage` auth tokens) | Django CSRF cookie + `X-CSRFToken` header enforced on all unsafe methods (`POST`/`PUT`/`PATCH`/`DELETE`). Server validates `AuthSession` + `user.is_active` + `institute.status` + `membership.status` on every request. |
| **Mobile (`apps/mobile`)** | Short-lived Access JWT (15m) + Rotating Refresh Token (30d) | `expo-secure-store` (Keychain/Keystore; zero credentials in `AsyncStorage`) | Refresh token stored SHA-256 hashed in `identity_auth_session` with `family_id` & `rotated_at`. Replaying an already-rotated token triggers **reuse detection** that revokes the entire `family_id` session chain immediately and emits a security `AuditEvent`. |
| **Privileged MFA** | TOTP (`pyotp`, RFC 6238) + single-use hashed recovery codes | Encrypted/hashed server-side (`identity_mfa_device`) | Enforced for `Platform Ops`, `Institute Owner`, and `Institute Administrator` accounts; recovery code usage audited. |

---

## 4. Transactional Outbox, Media, LiveKit & Offline Contracts (Gates F–H Ready)

- **Structured Logging & Redaction:** JSON logs attach `request_id`, `institute_id`, `actor_user_id` (UUID only) and strip `password`, `token`, `authorization`, `cookie`, `secret`, `otp`, `recovery_code` recursively.
- **Private S3 Uploads (Gate G):** Upload intent → server validates permission/quota/MIME/size → presigned PUT to `institutes/{institute_id}/{module}/{uuid}` → quarantine/scan → short-lived presigned GET.
- **LiveKit Integration (Gate H):** Short-lived scoped room JWTs minted only after live enrollment/session verification; signed raw-body webhooks deduplicated by `(provider, event_id)`; active participant kick on revocation.
- **Mobile Offline Sync (Gate G):** Account- and tenant-partitioned local cache + safe idempotent mutation queue with `base_version` returning `409 version_conflict` on stale edits; wiped on logout/switch/revocation; zero offline high-stakes exams or final offline money writes.
