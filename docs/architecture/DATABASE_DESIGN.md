# Database Design & PostgreSQL 18 Isolation Specification (Gate C Finalized)

**Document Status:** Finalized Gate C Schema & Migration Contract  
**Database Engine:** PostgreSQL 18 (`18.6` verified locally)  
**Primary Keys:** UUIDv7 (`uuid.uuid7()` in Python 3.14 — monotonic B-tree locality + non-enumerable public IDs)  
**Timestamps:** UTC `TIMESTAMPTZ` everywhere; Institute/Branch display & deadline evaluation uses explicit IANA timezone column (`Asia/Kolkata` default configurable per institute).

---

## 1. Dual-Role PostgreSQL Security & RLS Configuration

| DB Role | Privileges | Purpose |
| :--- | :--- | :--- |
| **`edtech_migrator`** | Table owner, DDL (`CREATE`, `ALTER`, `INDEX`), runs `manage.py migrate` | Schema migrations and RLS policy DDL ONLY (never used by API or Celery runtime). |
| **`edtech_app`** | `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`; `SELECT, INSERT, UPDATE, DELETE` on app tables (except `audit_event`: `SELECT, INSERT` only!) | Runtime Django API, Celery workers, and PostgreSQL test suite. Strictly constrained by `FORCE ROW LEVEL SECURITY`. |

### Fail-Closed RLS Policy Pattern (Applied to Tenant-Owned Tables in Gate E)
```sql
ALTER TABLE <tenant_table> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <tenant_table> FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON <tenant_table>
    FOR ALL
    TO edtech_app
    USING (
        institute_id = NULLIF(current_setting('app.current_institute_id', true), '')::uuid
    )
    WITH CHECK (
        institute_id = NULLIF(current_setting('app.current_institute_id', true), '')::uuid
    );
```
> **Note on Authentication & Platform Control Plane Tables:** Global identity/control tables (`identity_user`, `identity_auth_session`, `identity_account_invitation`, `identity_password_reset_token`, `identity_mfa_device`, `tenants_saas_plan`, `tenants_institute`, `tenants_permission`) are global metadata tables accessed via strict application policies. Tenant operational tables (`tenants_branch`, `tenants_role`, `tenants_role_grant`, `tenants_membership`, `tenants_branch_scope`, `tenants_tenant_subscription`, `tenants_feature_entitlement`, `tenants_tenant_setting`, `tenants_support_grant`, `identity_guardian_relationship`) enforce PostgreSQL `FORCE ROW LEVEL SECURITY` (with explicit controlled `app.platform_bypass = 'on'` ONLY inside audited platform-provisioning / login-membership-resolution transactions, strictly separate from tenant API requests!).

---

## 2. Gate E Implemented Entity-Relationship Diagram

```mermaid
erDiagram
    IDENTITY_USER ||--o{ IDENTITY_AUTH_SESSION : owns
    IDENTITY_USER ||--o{ IDENTITY_MFA_DEVICE : secures
    IDENTITY_USER ||--o{ TENANTS_MEMBERSHIP : holds
    TENANTS_SAAS_PLAN ||--o{ TENANTS_TENANT_SUBSCRIPTION : defines
    TENANTS_INSTITUTE ||--o{ TENANTS_TENANT_SUBSCRIPTION : subscribes
    TENANTS_INSTITUTE ||--o{ TENANTS_FEATURE_ENTITLEMENT : enables
    TENANTS_INSTITUTE ||--o| TENANTS_TENANT_SETTING : configures
    TENANTS_INSTITUTE ||--o{ TENANTS_BRANCH : operates
    TENANTS_INSTITUTE ||--o{ TENANTS_ROLE : defines
    TENANTS_ROLE ||--o{ TENANTS_ROLE_GRANT : grants
    TENANTS_PERMISSION ||--o{ TENANTS_ROLE_GRANT : catalog
    TENANTS_INSTITUTE ||--o{ TENANTS_MEMBERSHIP : contains
    TENANTS_ROLE ||--o{ TENANTS_MEMBERSHIP : assigns
    TENANTS_MEMBERSHIP ||--o{ TENANTS_BRANCH_SCOPE : restricts
    TENANTS_BRANCH ||--o{ TENANTS_BRANCH_SCOPE : scopes
    TENANTS_INSTITUTE ||--o{ IDENTITY_ACCOUNT_INVITATION : invites
    TENANTS_INSTITUTE ||--o{ IDENTITY_GUARDIAN_RELATIONSHIP : links
    TENANTS_INSTITUTE ||--o{ TENANTS_SUPPORT_GRANT : authorizes
    TENANTS_INSTITUTE ||--o{ AUDIT_EVENT : records
```

---

## 3. Gate E Exact Table Specifications (Implemented in Current Cycle)

### 3.1 `modules/identity`
1. **`identity_user`** (Custom `AbstractBaseUser` — **NO global `role` field**):
   - `id UUID PK`, `email CITEXT UNIQUE NOT NULL`, `phone_e164 VARCHAR(20) NULL` (partial unique where non-null), `full_name VARCHAR(150) NOT NULL`, `password VARCHAR(255) NOT NULL` (Argon2id/PBKDF2), `is_active BOOL DEFAULT true`, `is_email_verified BOOL DEFAULT false`, `is_platform_superadmin BOOL DEFAULT false`, `is_platform_support BOOL DEFAULT false`, `is_staff BOOL DEFAULT false`, `token_version INT DEFAULT 1`, `failed_login_count INT DEFAULT 0`, `locked_until TIMESTAMPTZ NULL`, `last_login TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
   - Indexes: `UNIQUE (email)`, partial `UNIQUE (phone_e164) WHERE phone_e164 IS NOT NULL`, `INDEX (is_active, is_platform_superadmin)`.
2. **`identity_mfa_device`**:
   - `id UUID PK`, `user_id UUID FK(identity_user) UNIQUE`, `totp_secret VARCHAR(64) NOT NULL`, `is_confirmed BOOL DEFAULT false`, `recovery_code_hashes JSONB DEFAULT '[]'`, `confirmed_at TIMESTAMPTZ NULL`, `last_used_step BIGINT NULL` (prevents TOTP replay within 30s window!).
3. **`identity_auth_session`**:
   - `id UUID PK`, `user_id UUID FK(identity_user)`, `client_type VARCHAR(16)` (`WEB`/`MOBILE_ANDROID`/`MOBILE_IOS`), `family_id UUID NOT NULL`, `refresh_token_hash CHAR(64) UNIQUE NOT NULL`, `active_membership_id UUID NULL`, `mfa_verified_at TIMESTAMPTZ NULL`, `device_name VARCHAR(120)`, `ip_address INET NULL`, `user_agent VARCHAR(512)`, `expires_at TIMESTAMPTZ NOT NULL`, `rotated_at TIMESTAMPTZ NULL`, `revoked_at TIMESTAMPTZ NULL`, `revoked_reason VARCHAR(64) DEFAULT ''`, `created_at TIMESTAMPTZ`.
   - Indexes: `INDEX (user_id, revoked_at) WHERE revoked_at IS NULL`, `INDEX (family_id)`, `INDEX (expires_at)`.
4. **`identity_account_invitation`**:
   - `id UUID PK`, `institute_id UUID NULL FK(tenants_institute)`, `email CITEXT NOT NULL`, `full_name VARCHAR(150)`, `role_id UUID NULL`, `branch_ids_json JSONB DEFAULT '[]'`, `token_hash CHAR(64) UNIQUE NOT NULL`, `invited_by_id UUID FK(identity_user)`, `status VARCHAR(24)` (`PENDING`/`ACCEPTED`/`EXPIRED`/`REVOKED`), `expires_at TIMESTAMPTZ NOT NULL`, `accepted_at TIMESTAMPTZ NULL`, `accepted_by_id UUID NULL`, `created_at TIMESTAMPTZ`.
   - Index: `INDEX (email, status)`, `INDEX (institute_id, status)`.
5. **`identity_password_reset_token`**:
   - `id UUID PK`, `user_id UUID FK(identity_user)`, `token_hash CHAR(64) UNIQUE NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`.
6. **`identity_guardian_relationship`** *(Foundation model in Gate E; full admissions/verification operational UI in Gate F — Tenant-Scoped + RLS)*:
   - `id UUID PK`, `institute_id UUID NOT NULL FK(tenants_institute)`, `guardian_membership_id UUID NOT NULL`, `student_membership_id UUID NOT NULL`, `relationship_type VARCHAR(32)`, `status VARCHAR(32)` (`PENDING_VERIFICATION`/`VERIFIED`/`REJECTED`/`REVOKED`), `is_restricted BOOL DEFAULT false`, `effective_from DATE NULL`, `effective_to DATE NULL`, `verified_by_id UUID NULL`, `verified_at TIMESTAMPTZ NULL`, `revoked_at TIMESTAMPTZ NULL`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
   - Constraints: Composite tenant FKs `(institute_id, guardian_membership_id)` & `(institute_id, student_membership_id)` → `tenants_membership(institute_id, id)`; `CHECK (guardian_membership_id <> student_membership_id)`; partial `UNIQUE (institute_id, guardian_membership_id, student_membership_id) WHERE status IN ('PENDING_VERIFICATION', 'VERIFIED')`.

### 3.2 `modules/tenants`
1. **`tenants_saas_plan`** (Global): `id UUID PK`, `code VARCHAR(64) UNIQUE`, `name VARCHAR(120)`, `description TEXT`, `default_max_branches INT`, `default_max_students INT`, `default_max_staff INT`, `default_storage_gb INT`, `default_features_json JSONB`, `is_active BOOL`, `created_at`, `updated_at`.
2. **`tenants_institute`** (Global Root): `id UUID PK`, `name VARCHAR(200) NOT NULL`, `slug CITEXT UNIQUE NOT NULL`, `legal_name VARCHAR(200)`, `timezone VARCHAR(64) DEFAULT 'Asia/Kolkata'`, `currency CHAR(3) DEFAULT 'INR'`, `contact_email CITEXT`, `contact_phone VARCHAR(20)`, `status VARCHAR(24)` (`PROVISIONING`/`ACTIVE`/`SUSPENDED`/`ARCHIVED`), `suspended_reason TEXT DEFAULT ''`, `suspended_at TIMESTAMPTZ NULL`, `created_by_id UUID NULL`, `created_at`, `updated_at`.
3. **`tenants_tenant_subscription`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID FK`, `plan_id UUID FK(tenants_saas_plan)`, `status VARCHAR(24)` (`ACTIVE`/`TRIAL`/`GRACE`/`SUSPENDED`/`CANCELLED`), `max_branches INT`, `max_students INT`, `max_staff INT`, `max_storage_gb INT`, `starts_on DATE`, `ends_on DATE NULL`, `notes TEXT`, `created_at`, `updated_at`. Partial `UNIQUE (institute_id) WHERE status IN ('ACTIVE','TRIAL','GRACE')`.
4. **`tenants_feature_entitlement`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID FK`, `feature_key VARCHAR(64)`, `is_enabled BOOL`, `config_json JSONB`, `UNIQUE (institute_id, feature_key)`.
5. **`tenants_tenant_setting`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID UNIQUE FK`, `require_staff_mfa BOOL DEFAULT true`, `default_attendance_threshold_pct INT DEFAULT 75`, `allow_live_recordings BOOL DEFAULT false`, `settings_json JSONB DEFAULT '{}'`, `updated_at`.
6. **`tenants_branch`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `code VARCHAR(32) NOT NULL`, `name VARCHAR(150) NOT NULL`, `address_line VARCHAR(255)`, `city VARCHAR(100)`, `timezone VARCHAR(64) DEFAULT 'Asia/Kolkata'`, `is_virtual BOOL DEFAULT false`, `status VARCHAR(24)` (`ACTIVE`/`INACTIVE`/`ARCHIVED`), `created_at`, `updated_at`.
   - Constraints: `UNIQUE (institute_id, id)` (for composite FKs), `UNIQUE (institute_id, code)`. Index: `(institute_id, status)`.
7. **`tenants_permission`** (Global Seeded Catalog): `codename VARCHAR(100) PK`, `module VARCHAR(40)`, `description VARCHAR(255)`, `is_delegatable_to_custom_role BOOL DEFAULT true`, `is_platform_only BOOL DEFAULT false`.
8. **`tenants_role`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `code VARCHAR(64) NOT NULL`, `name VARCHAR(120) NOT NULL`, `role_category VARCHAR(32)` (`INSTITUTE_OWNER`/`INSTITUTE_ADMIN`/`BRANCH_MANAGER`/`ACADEMIC_COORDINATOR`/`ACCOUNTANT`/`RECEPTIONIST`/`TEACHER`/`TEACHING_ASSISTANT`/`STUDENT`/`GUARDIAN`/`CUSTOM`), `is_system_role BOOL DEFAULT false`, `is_active BOOL DEFAULT true`, `created_at`, `updated_at`.
   - Constraints: `UNIQUE (institute_id, id)`, `UNIQUE (institute_id, code)`.
9. **`tenants_role_grant`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `role_id UUID NOT NULL`, `permission_codename VARCHAR(100) FK(tenants_permission)`.
   - Constraints: Composite FK `(institute_id, role_id)` → `tenants_role(institute_id, id)`; `UNIQUE (institute_id, role_id, permission_codename)`.
10. **`tenants_membership`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `user_id UUID NOT NULL FK(identity_user)`, `role_id UUID NOT NULL`, `all_branches_access BOOL DEFAULT false`, `status VARCHAR(24)` (`INVITED`/`ACTIVE`/`SUSPENDED`/`DEACTIVATED`), `permission_version INT DEFAULT 1`, `member_code VARCHAR(64) DEFAULT ''`, `invited_by_id UUID NULL`, `joined_at TIMESTAMPTZ NULL`, `deactivated_at TIMESTAMPTZ NULL`, `created_at`, `updated_at`.
    - Constraints: `UNIQUE (institute_id, id)`, Composite FK `(institute_id, role_id)` → `tenants_role(institute_id, id)`, partial `UNIQUE (institute_id, user_id, role_id) WHERE status IN ('INVITED', 'ACTIVE', 'SUSPENDED')`. Indexes: `(user_id, status)`, `(institute_id, status)`.
11. **`tenants_branch_scope`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `membership_id UUID NOT NULL`, `branch_id UUID NOT NULL`.
    - Constraints: Composite FKs `(institute_id, membership_id)` → `tenants_membership(institute_id, id)` and `(institute_id, branch_id)` → `tenants_branch(institute_id, id)`; `UNIQUE (institute_id, membership_id, branch_id)`.
12. **`tenants_support_grant`** *(Tenant-Scoped + RLS)*: `id UUID PK`, `institute_id UUID NOT NULL FK`, `support_user_id UUID NOT NULL FK(identity_user)`, `approved_by_id UUID NOT NULL FK(identity_user)`, `reason TEXT NOT NULL`, `ticket_reference VARCHAR(100) NOT NULL`, `access_level VARCHAR(24) DEFAULT 'READ_ONLY'`, `starts_at TIMESTAMPTZ NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ NULL`, `revoked_by_id UUID NULL`, `created_at TIMESTAMPTZ`.
    - Constraints: `CHECK (expires_at > starts_at AND expires_at <= starts_at + INTERVAL '4 hours')`.

### 3.3 `modules/audit`
- **`audit_event`** *(Append-Only — Immutable PG Trigger)*:
  - `id UUID PK`, `institute_id UUID NULL FK(tenants_institute)`, `actor_user_id UUID NULL`, `support_grant_id UUID NULL`, `scope VARCHAR(16)` (`PLATFORM`/`TENANT`), `action VARCHAR(100) NOT NULL`, `target_type VARCHAR(64)`, `target_id VARCHAR(64)`, `reason TEXT DEFAULT ''`, `metadata_json JSONB DEFAULT '{}'` *(redacted before save)*, `ip_address INET NULL`, `request_id VARCHAR(64)`, `created_at TIMESTAMPTZ NOT NULL`.
  - PostgreSQL Trigger `prevent_audit_event_mutation` raises an exception on any `UPDATE` or `DELETE`, AND `edtech_app` is granted only `SELECT, INSERT` on `audit_event`.
  - Indexes: `(scope, created_at DESC)`, `(institute_id, created_at DESC)`, `(institute_id, action, created_at DESC)`.

---

## 4. Gate F Implemented Schema Extensions (Migrated & Verified on PG18)

All 45 Gate F tenant-owned tables (bringing the platform total to **55 RLS-forced tenant tables**, **90 composite tenant-consistent foreign keys**, and **8 append-only PostgreSQL trigger-protected tables**) enforce `FORCE ROW LEVEL SECURITY` for non-owner `edtech_app`:

- **`modules/admissions` (`admissions/migrations/0001_initial`, `0002_rls_and_composite_fks` — 8 RLS tables, 10 composite FKs, 3 append-only triggers):**
  `admissions_enquiry`, `admissions_enquiry_activity` *(append-only)*, `admissions_student_profile` *(minimized PII, unique institute-level `admission_number`)*, `admissions_student_history` *(append-only)*, `admissions_guardian_verification_event` *(append-only)*, `admissions_import_job`, `admissions_import_row_result`, `admissions_admission_sequence`. Reconciled with existing `identity_guardian_relationship` (`identity/migrations/0003_*` — zero duplicate guardian model).
- **`modules/academics` (`academics/migrations/0001_initial`, `0002_rls_and_composite_fks` — 14 RLS tables, 30 composite FKs, 1 append-only trigger):**
  `academics_academic_year`, `academics_subject`, `academics_course`, `academics_course_subject`, `academics_classroom`, `academics_batch`, `academics_teacher_profile`, `academics_teacher_subject_expertise`, `academics_teacher_assignment`, `academics_batch_enrollment` *(concurrency-locked capacity + non-destructive historical batch transfers preserving fees/attendance)*, `academics_timetable_slot`, `academics_timetable_exception`, `academics_class_session`, `academics_class_session_history` *(append-only)*.
- **`modules/attendance` (`attendance/migrations/0001_initial`, `0002_rls_and_composite_fks` — 7 RLS tables, 16 composite FKs):**
  `attendance_teacher_work`, `attendance_teacher_correction`, `attendance_student_register` *(optimistic `version` + `last_sync_op_id`)*, `attendance_student_record` *(initializes strictly `UNMARKED`)*, `attendance_qr_token`, `attendance_qr_checkin` *(evidence only)*, `attendance_student_correction`.

---

## 5. Gate G Implemented Schema Extensions (Migrated & Verified on Clean PG18)

All 32 Gate G tenant-owned tables (bringing verified clean-DB platform totals across `38` migrations to **87 RLS-forced tenant tables**, **158 composite tenant-consistent foreign keys**, and **20 append-only PostgreSQL mutation-blocking triggers**) enforce `FORCE ROW LEVEL SECURITY` for non-owner `edtech_app` (`rolbypassrls = false`):

- **`modules/content` (`content/migrations/0001_initial`, `0002_rls_and_composite_fks` — 10 RLS tables, 19 composite FKs, 3 append-only triggers):**
  `content_storage_usage`, `content_file_asset` *(private tenant storage key, magic-byte detected MIME, SHA-256 checksum, fail-closed `QUARANTINED`→`CLEAN|REJECTED`)*, `content_upload_intent`, `content_file_scan_record` *(append-only)*, `content_file_access_event` *(append-only)*, `content_resource_category`, `content_resource` *(`DRAFT`/`PUBLISHED`/`ARCHIVED`, offline TTL)*, `content_resource_version` *(append-only)*, `content_resource_audience`, `content_resource_entitlement` *(revoked on archive)*.
- **`modules/assignments` (`assignments/migrations/0001_initial`, `0002_rls_and_composite_fks` — 6 RLS tables, 15 composite FKs, 2 append-only triggers):**
  `assignments_assignment`, `assignments_attachment`, `assignments_submission` *(exact `Decimal` marks, separate `private_grader_notes`)*, `assignments_submission_version` *(append-only, idempotency unique constraint)*, `assignments_submission_attachment`, `assignments_grade_event` *(append-only)*.
- **`modules/assessments` (`assessments/migrations/0001_initial`, `0002_rls_and_composite_fks` — 16 RLS tables, 34 composite FKs, 7 append-only triggers):**
  `assessments_question_bank`, `assessments_question`, `assessments_question_version` *(append-only immutable question snapshot)*, `assessments_exam`, `assessments_exam_item`, `assessments_exam_audience`, `assessments_exam_accommodation`, `assessments_exam_version` *(append-only frozen published exam)*, `assessments_exam_version_item` *(append-only)*, `assessments_exam_attempt` *(partial unique constraint enforcing max 1 concurrent `IN_PROGRESS` attempt per student/exam version, server deadline, `attempt_version`)*, `assessments_attempt_answer` *(`client_seq` stale-write guard, `Decimal` objective/manual marks)*, `assessments_attempt_event` *(append-only disclosed informational log)*, `assessments_manual_grading_record` *(append-only)*, `assessments_exam_result` *(explicit `PASSED`/`FAILED`/`PENDING_GRADING`/`ABSENT`/`NOT_ATTEMPTED`)*, `assessments_result_publication` *(append-only)*, `assessments_result_revision` *(append-only audited post-publication amendments)*.
- **`modules/notifications` (`notifications/migrations/0003_*`):** Extended outbox event types for assignment publication/submission/feedback and result publication/amendment with deterministic idempotency keys and lock-screen redaction.
- **`modules/billing` (`billing/migrations/0001_initial`, `0002_rls_and_composite_fks` — 12 RLS tables, 21 composite FKs, 3 append-only triggers):**
  `billing_fee_plan`, `billing_fee_plan_component`, `billing_student_fee_agreement` *(frozen snapshot, `Decimal(12,2)` INR, `REJECT_OVERPAYMENT` policy)*, `billing_fee_installment`, `billing_fee_concession`, `billing_manual_payment` *(explicit `MANUALLY_RECORDED_NOT_GATEWAY_VERIFIED`, idempotency key)*, `billing_payment_allocation`, `billing_fee_receipt_sequence`, `billing_fee_receipt` *(append-only, non-GST disclaimer)*, `billing_payment_reversal` *(append-only)*, `billing_fee_ledger` *(append-only Debit/Credit/Running Balance journal)*, `billing_agreement_sequence`.
- **`modules/notifications` (`notifications/migrations/0001_initial`, `0002_rls_and_composite_fks` — 4 RLS tables, 7 composite FKs):**
  `notifications_notice`, `notifications_outbox_event` *(DB-backed transactional outbox w/ idempotency, retries & lock-screen PII/fee redaction)*, `notifications_user_notification`, `notifications_preference`.

### Gate H Implemented Schema Extensions (Migrated & Verified on Clean PG18)

All 6 Gate H tenant-owned tables plus 1 global append-only webhook deduplication table (bringing verified clean-DB platform totals across `41` migrations to **93 RLS-forced tenant tables**, **173 composite tenant-consistent foreign keys**, and **23 append-only PostgreSQL mutation-blocking triggers**) enforce `FORCE ROW LEVEL SECURITY` for non-owner `edtech_app` (`rolbypassrls = false`):

- **`modules/live_classes` (`live_classes/migrations/0001_initial`, `0002_rls_and_composite_fks` — 6 RLS tables, 15 composite FKs, 3 append-only triggers):**
  `live_classes_room` *(1:1 with `ONLINE`/`HYBRID` `ClassSession`, opaque `livekit_room_name`, `SCHEDULED`/`LIVE`/`ENDED`/`CANCELLED`, `min_attendance_duration_pct`, recording opt-in metadata with `T-H03` egress deferred)*, `live_classes_join_grant` *(append-only immutable ledger of short-lived HS256 JWT grants with opaque `m_<membership_uuid_hex>` identities — zero PII)*, `live_classes_participant_session` *(multi-interval `intervals_json`, `join_count`, `reconnect_count`, merged `total_duration_seconds`, `was_kicked` block)*, `live_classes_chat_message` *(moderated classroom chat with soft-delete tombstone)*, `live_classes_hand_raise` *(partial unique constraint allowing max 1 active `RAISED` hand per participant/room)*, `live_classes_moderation_event` *(append-only immutable moderation & lifecycle log)*, and global `live_classes_webhook_event` *(append-only `event_id` deduplication ledger for signed LiveKit webhooks)*.
- **`modules/notifications` (`notifications/migrations/0004_*`):** Added `LIVE_CLASS_STARTED` and `LIVE_CLASS_CANCELLED` outbox event types with deterministic idempotency keys and lock-screen redaction.

### Planned Future Schema Extensions (Gate H2 / Gate I–J — NOT Migrated in Gate H1)
- **Gate H2 (P1 Deferred — `T-H03`):** `RecordingAsset`, recording consent & private S3 egress retention lifecycle.
- **Gate I/Operations:** `RetentionPolicy`, `ConsentRecord`, query-plan review and partitioning assessment for `audit_event` and attendance/event logs.

---

## 5. Deletion, Archival & Retention Matrix

| Entity Group | Deletion Policy | Retention & Legal Hold Rule |
| :--- | :--- | :--- |
| Users, Memberships, Institutes, Branches | **No hard delete** (`DEACTIVATED` / `ARCHIVED` / `SUSPENDED`) | Preserve relational & audit integrity; PII erasure via anonymization workflow after statutory retention expires (subject to legal hold). |
| Guardian Links, Support Grants | **No hard delete** (`REVOKED` / `EXPIRED`) | Retained permanently for child-safety & compliance auditability. |
| Audit Events | **Strictly immutable (DB trigger blocks UPDATE/DELETE)** | Retained minimum 7 years (or legal hold). |
| Auth Sessions, Invitations, Password Resets | Ephemeral cleanup allowed > 90 days post-revocation/expiry | Purged via scheduled hygiene job; revocation events preserved in `audit_event`. |
| Attendance, Grades, Receipts, Payments *(Gate F/G)* | **Never hard-deleted** (`PROTECT` FK); amended only via audited corrections / revisions / compensating reversals | Statutory academic & tax retention (minimum 7–8 years for financial receipts in India, confirmed with counsel). |
