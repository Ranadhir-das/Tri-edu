# API Contract Specification (Gate C Finalized)

**Document Status:** Finalized Gate C API Contract  
**Base Prefix:** `/api/v1/`  
**OpenAPI Specification:** OpenAPI 3.1 generated from Django via `drf-spectacular` (`/api/v1/schema/` in local/CI; disabled or admin-gated in production) → typed TypeScript client generated into `packages/api-client/`.

---

## 1. Standard Response & Error Contracts

### Success Envelope
- Single item: `{ "data": { ... }, "meta": { "request_id": "..." } }`
- Paginated list (`page`, `page_size` max `100`):
  `{ "data": [...], "pagination": { "page": 1, "page_size": 25, "total_count": 40, "total_pages": 2 }, "meta": { "request_id": "..." } }`

### Standardized Error Envelope (RFC 7807 Compatible)
```json
{
  "error": {
    "code": "permission_denied",
    "message": "You do not have permission to perform this action.",
    "status": 403,
    "request_id": "019...",
    "field_errors": {}
  }
}
```
Stable Error Codes: `authentication_required` (401), `invalid_credentials` (401), `session_revoked` (401), `token_expired` (401), `mfa_required` (403), `mfa_invalid` (400), `permission_denied` (403), `tenant_access_denied` (403), `institute_suspended` (403), `branch_scope_denied` (403), `guardian_unverified` (403), `resource_not_found` (404), `validation_error` (400), `invalid_state_transition` (409), `version_conflict` (409), `quota_exceeded` (403), `rate_limit_exceeded` (429).

---

## 2. Gate E Implemented Endpoints (Live in Current Cycle)

### Health & Schema
- `GET /health/live` — Liveness probe (unauthenticated, minimal JSON)
- `GET /health/ready` — Readiness probe verifying PostgreSQL connectivity
- `GET /api/v1/schema/` — OpenAPI 3.1 schema (local/dev/CI)

### Authentication, Sessions & MFA (`/api/v1/auth/*` & `/api/v1/me/*`)
- `GET /api/v1/auth/csrf` — Issues CSRF cookie for Web clients
- `POST /api/v1/auth/login` — Web login (sets `HttpOnly; SameSite=Lax` auth cookies; returns MFA requirement if privileged user has MFA enrolled/required)
- `POST /api/v1/auth/mobile/login` — Mobile login (returns short-lived access JWT + rotating refresh token for `expo-secure-store`)
- `POST /api/v1/auth/mfa/setup` — Generates TOTP secret + provisioning URI + one-time recovery codes
- `POST /api/v1/auth/mfa/confirm` — Confirms TOTP enrollment & marks session MFA-verified
- `POST /api/v1/auth/mfa/verify` — Verifies TOTP or recovery code for active login challenge
- `POST /api/v1/auth/refresh` — Rotates refresh token (Web cookie or Mobile body) with reuse detection (revokes full session family on reuse!)
- `POST /api/v1/auth/logout` | `POST /api/v1/auth/logout-all` — Revokes active session or all user sessions
- `POST /api/v1/auth/select-membership` — Validates requested `membership_id` belongs to caller, is `ACTIVE`, and institute is `ACTIVE`; binds `active_membership_id` on server session
- `POST /api/v1/auth/password-reset/request` | `POST /api/v1/auth/password-reset/confirm` — Non-enumerating password recovery flow
- `GET /api/v1/auth/invitations/{token}` | `POST /api/v1/auth/invitations/{token}/accept` — Validates expiring invitation, creates/links User with strong password, activates `InstituteMembership`
- `GET /api/v1/me` — Authenticated user profile, MFA status, active membership & permissions
- `GET /api/v1/me/memberships` — All memberships held by caller across institutes
- `GET /api/v1/me/sessions` | `DELETE /api/v1/me/sessions/{id}` — List & revoke individual sessions

### Platform Super Admin (`/api/v1/platform/*` — Requires `is_platform_superadmin=True` + MFA)
- `GET /api/v1/platform/overview` — Real operational counts (institutes, branches, active plans, support grants — zero student data)
- `GET/POST /api/v1/platform/plans` | `PATCH /api/v1/platform/plans/{id}` — Manual SaaS plan management
- `GET/POST /api/v1/platform/institutes` — List (search/filter/paginate) & create institute (with initial branch, plan, manual subscription quotas & optional initial owner invite)
- `GET/PATCH /api/v1/platform/institutes/{id}` — Institute detail, branches summary, subscription & quotas
- `POST /api/v1/platform/institutes/{id}/activate` | `POST .../suspend` — Audited tenant lifecycle transitions
- `POST /api/v1/platform/institutes/{id}/invite-owner` — Send expiring owner invitation
- `GET/POST /api/v1/platform/support-grants` | `POST .../support-grants/{id}/revoke` — Time-limited (≤ 4h), reasoned, read-only audited support grants
- `GET /api/v1/platform/audit-events` — Paginated, filterable platform operational audit log

### Tenant-Scoped Institute Operations (`/api/v1/institutes/current/*` — Uses Verified Server `active_membership`)
- `GET/PATCH /api/v1/institutes/current` — Active institute profile, settings, active subscription & real operational counts (branches, active members)
- `GET/POST /api/v1/institutes/current/branches` | `GET/PATCH /api/v1/institutes/current/branches/{id}` — Branch management (strictly respecting `BranchScope` for branch-scoped actors!)
- `GET /api/v1/institutes/current/permissions` — Available institute permission catalog (filtered by caller's ceiling)
- `GET/POST /api/v1/institutes/current/roles` | `PATCH /api/v1/institutes/current/roles/{id}` — View built-in roles; create/edit custom roles enforcing non-escalation ceiling
- `GET /api/v1/institutes/current/memberships` | `PATCH /api/v1/institutes/current/memberships/{id}` — Staff/member directory (search/filter/paginate), role/branch-scope updates, activate/deactivate
- `GET/POST /api/v1/institutes/current/invitations` | `POST .../invitations/{id}/revoke` — Invite staff/teachers/members with permitted role + branch scopes
- `GET /api/v1/institutes/current/audit-events` — Tenant-scoped audit history
- `GET /api/v1/institutes/current/guardian-links/my-wards` — Foundation guardian endpoint proving strict verification enforcement (`status='VERIFIED'`, non-restricted, active dates — unverified links return zero/403)
- `GET /api/v1/institutes/current/exports/audit` — Protected tenant-scoped audit CSV export proving authorization enforcement on exports

---

## 3. Planned Future Endpoints (Documented — NOT Exposed as Placeholder APIs in Gate E)
- **Gate F:** `/enquiries`, `/admissions`, `/imports`, `/academic-years`, `/courses`, `/subjects`, `/batches`, `/enrollments`, `/teacher-assignments`, `/timetable`, `/sessions`, `/attendance`, `/staff-attendance`, `/fee-plans`, `/invoices`, `/payments`, `/payments/{id}/reverse`, `/receipts`, `/student-ledgers`, `/notices`, `/notifications`, `/reports`.
- **Gate G:** `/resources`, `/files/upload-intents`, `/files/{id}/download`, `/assignments`, `/submissions`, `/questions`, `/exams`, `/attempts`, `/results`, `/sync/delta`, `/sync/mutations`.
- **Gate H:** `/sessions/{id}/live-token`, `/webhooks/livekit`, `/recordings/{id}/playback` (P1).
- **Gate J:** `/webhooks/payments/{provider}` (P2).
