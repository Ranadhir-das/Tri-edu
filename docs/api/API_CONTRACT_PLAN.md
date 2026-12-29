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

## 3. Gate F Implemented Endpoints (Live & Validated in OpenAPI 3.1)

Canonical slashless paths under `/api/v1/institutes/current/`:

- **Admissions, Students & Guardians (`admissions/*`):** `GET/POST enquiries`, `GET/PATCH enquiries/{id}`, `POST enquiries/{id}/reopen`, `POST enquiries/{id}/convert`, `GET/POST students`, `GET/PATCH students/{id}`, `GET/POST guardians`, `POST guardians/{id}/verify`, `POST guardians/{id}/revoke`, `GET imports/template`, `GET imports`, `POST imports/dry-run`, `POST imports/{id}/commit`, `GET imports/{id}/errors`.
- **Academics, Teachers, Batches & Timetable (`academics/*`):** `GET/POST academic-years`, `GET/POST subjects`, `GET/POST courses`, `GET/POST classrooms`, `GET/POST batches`, `GET batches/{id}/roster`, `GET/POST teachers`, `GET/POST teacher-assignments`, `POST teacher-assignments/{id}/end`, `GET/POST enrollments`, `POST enrollments/{id}/transfer`, `POST enrollments/{id}/status`, `GET/POST timetable-slots`, `GET/POST timetable-exceptions`, `POST timetable-slots/generate-sessions`, `GET/POST sessions`, `GET sessions/{id}`, `POST sessions/{id}/{reschedule,substitute,start,complete,cancel}`.
- **Attendance (`attendance/*`):** `GET staff`, `POST staff/check-in`, `POST staff/{id}/check-out`, `GET/POST staff/corrections`, `POST staff/corrections/{id}/review`, `GET/PUT sessions/{id}/register`, `POST sessions/{id}/register/finalize`, `POST sessions/{id}/qr-token`, `POST qr-checkin`, `GET/POST corrections`, `POST corrections/{id}/review`, `GET my`, `GET wards/{student_membership_id}`, `GET students/{student_profile_id}`.
- **Manual Fee Management (`finance/*`):** `GET overview`, `GET/POST plans`, `GET/POST agreements`, `GET students/{student_profile_id}/ledger`, `GET/POST concessions`, `POST concessions/{id}/review`, `GET/POST payments`, `POST payments/{id}/reverse`, `GET receipts/{id}`, `GET my`, `GET wards/{student_membership_id}`.
- **Notices & Outbox (`notices`, `notices/*`):** `GET/POST notices`, `POST notices/{id}/{publish,archive}`, `GET notices/inbox`, `POST notices/inbox/{id}/read`, `GET/PATCH notices/preferences`, `GET/POST notices/outbox`.
- **Reports & Scoped Exports (`reports/*`):** `GET enrollment`, `GET attendance`, `GET finance`, `GET academics`, `GET exports/{enrollment,attendance,finance,academics}`.

## 4. Gate G Implemented Endpoints (Live & Validated in OpenAPI 3.1 v1.2.0)

Canonical slashless paths under `/api/v1/institutes/current/`:

- **Private File Storage & Learning Resources (`content/*`):** `GET storage-usage`, `GET files`, `POST upload-intents`, `POST upload-intents/{intent_id}/upload`, `POST files/{file_asset_id}/quarantine-review` *(requires `lms.file.approve_quarantine`)*, `GET files/{file_asset_id}/download` *(authenticated immediate-revocation stream)*, `POST files/{file_asset_id}/download-grant` *(60s signed grant)*, `GET files/signed/{grant_token}`, `GET/POST resources`, `GET resources/{id}`, `POST resources/{id}/{versions,publish,archive}`, `GET offline-manifest`.
- **Homework & Assignments (`assignments`, `assignments/*`):** `GET/POST assignments`, `GET assignments/{id}`, `POST assignments/{id}/{publish,close,archive}`, `GET assignments/{id}/submissions` *(grading queue + `not_submitted_students`)*, `GET/PUT assignments/{id}/my-submission`, `POST assignments/{id}/submit`, `POST assignments/submissions/{id}/{grade,return,publish-feedback}`, `GET assignments/wards/{student_membership_id}`.
- **Question Bank, Timed Examinations & Controlled Results (`assessments/*`):** `GET/POST banks`, `GET/POST questions` *(strictly staff-only)*, `POST questions/{id}/versions`, `GET/POST exams`, `GET exams/{id}`, `POST exams/{id}/publish`, `GET/POST exams/{id}/accommodations`, `GET exams/{id}/attempts` *(staff grading queue)*, `POST exams/{id}/start` *(student start/resume — zero answer keys)*, `GET attempts/{id}`, `PUT attempts/{id}/answers` *(serialized idempotent autosave)*, `POST attempts/{id}/submit`, `POST attempts/{id}/events`, `POST attempt-answers/{id}/grade`, `POST exams/{id}/publish-results` *(requires `assessments.result.publish`)*, `GET results`, `POST results/{id}/amend`, `GET my/results`, `GET my/results/{id}`, `GET my/progress`, `GET wards/{student_membership_id}/{results,results/{id},progress}`.

## 5. Gate H Implemented Endpoints (Live & Validated in OpenAPI 3.1 v1.3.0)

Canonical slashless paths under `/api/v1/institutes/current/live-classes/` and `/api/v1/webhooks/livekit`:

- **Live Classrooms (`live-classes/*`):**
  - `GET/POST rooms` — Role-scoped listing (enrolled batch students, assigned teachers, branch/institute admins; Guardians strictly denied `403`) & scheduling bound 1:1 to `ONLINE`/`HYBRID` `ClassSession`
  - `GET rooms/{room_id}` — Room state bundle (participants, moderated chat, raise-hand queue, host-only immutable moderation log)
  - `POST rooms/{room_id}/{start,end,cancel}` — Host lifecycle transitions synchronizing linked `ClassSession` & emitting lock-screen-safe notifications
  - `PATCH rooms/{room_id}/controls` — Host moderation policy toggles (`chat_enabled`, `student_mic_allowed`, `student_camera_allowed`, `screen_share_allowed`)
  - `POST rooms/{room_id}/join-token` — Issues short-lived (`<= 300s`) LiveKit HS256 JWT with opaque PII-free `m_<membership_uuid_hex>` identity (`roomRecord: false` always); re-validates active institute, membership, enrollment, `LIVE` status, and kick-block on every call
  - `POST rooms/{room_id}/presence` — Participant `JOINED`/`RECONNECTED`/`HEARTBEAT`/`LEFT` interval telemetry
  - `POST rooms/{room_id}/participants/{membership_id}/moderate` — Host `MUTE_AUDIO`, `UNMUTE_AUDIO`, `MUTE_VIDEO`, `KICK_PARTICIPANT` (invokes LiveKit `RemoveParticipant` & blocks re-entry)
  - `POST rooms/{room_id}/chat` | `POST rooms/{room_id}/chat/{message_id}/delete` — Moderated chat & host tombstone deletion
  - `POST rooms/{room_id}/hands` | `POST rooms/{room_id}/hands/{hand_id}/resolve` — Raise/lower hand & host `CALL_ON`/`DISMISS`
  - `POST rooms/{room_id}/recording` — Explicit recording gate (`403` when opt-in disabled, `501` `recording_egress_deferred_t_h03` when opted in; zero fake recordings)
  - `GET/POST rooms/{room_id}/attendance-reconcile` — Multi-interval presence duration calculator & `DRAFT`-only attendance register sync (`409` if register is already `FINALIZED`; teacher finalization remains mandatory)
- **LiveKit Signed Webhook (`POST /api/v1/webhooks/livekit`):** Unauthenticated route strictly authenticated via HS256 LiveKit JWT + constant-time SHA-256 over exact raw `request.body` bytes (`401` on invalid/tampered signature) with global append-only `event_id` deduplication.

## 6. Planned Future Endpoints (Documented — NOT Exposed as Placeholder APIs in Gate H1)
- **Gate H2 (P1 Deferred — `T-H03`):** Recording egress start/stop & private S3 playback endpoints.
- **Gate J (P2 Deferred):** `/webhooks/payments/{provider}` online payment gateway webhooks.
