# User Journeys & Critical End-to-End Workflows

**Document Status:** Approved Gate B / Gate C Reference  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 4)

---

## 1. Critical End-to-End Journeys

### Journey 1 — Platform Provisioning, Institute Onboarding & Verified Guardian Setup (`TEN-01`, `ID-01`, `ADM-01`, `ACA-01`)
1. **Platform Operator** logs into `/platform/login` with password + TOTP MFA.
2. Creates **Institute A** (name, unique slug, timezone, initial branch, SaaS plan, manual subscription quotas for students/staff/branches) and sends an expiring **Institute Owner Invitation**.
3. **Institute Owner** opens `/invite/[token]`, sets a strong password, enrolls MFA, and signs into `/institute`.
4. Owner creates additional branches, configures custom/built-in staff roles, and invites a **Teacher** (and in Gate F: Academic Coordinator, Accountant, Receptionist).
5. Teacher accepts invitation, signs into `/teacher`, sees only authorized institute context, and is denied admin actions (`403`).
6. *(Gate F)* Receptionist/Admin captures Enquiry → converts to Student (deduplicating on verified email/phone so existing identities receive a new `InstituteMembership` rather than duplicate `User`) → assigns Batch → links & verifies **Guardian** with effective dates and optional restriction flags.

**Edge Cases:** Suspended institute immediately blocks login and active sessions (`403 institute_suspended`); expired or already-consumed invite tokens return `410/400`; revoking a membership invalidates existing access tokens and blocks refresh.

---

### Journey 2 — Physical / Hybrid Class Attendance (`CLS-01`, `ATT-01`, `COM-01`) *(Gate F)*
1. Teacher opens scheduled physical/hybrid `ClassSession` on Web or Mobile.
2. Optional short-lived rotating signed QR code allows enrolled students to record `CheckInEvidence` (**never sole proof of presence**).
3. Teacher reviews roster, marks/adjusts each enrolled student, and finalizes attendance (preventing duplicates via `(tenant_id, session_id, enrollment_id)`).
4. Absence notifications are enqueued via transactional Outbox (lock-screen push payload excludes sensitive academic details).
5. Subsequent edits require an audited `AttendanceCorrection` with mandatory reason and authorized approval.
6. Teacher's own work attendance (`StaffAttendance`) is tracked independently.

---

### Journey 3 — Live Online / Hybrid Teaching (`CLS-01`, `VID-01`, `ATT-01`) *(Gate H)*
1. Teacher starts scheduled online/hybrid session; Django creates/binds LiveKit room and issues a short-lived teacher token (publish + moderate).
2. Enrolled student requests `/sessions/{id}/live-token`; Django verifies active membership, active enrollment, non-suspended institute, and session `LIVE` state, returning a short-lived subscribe-by-default token.
3. LiveKit emits signed webhooks on join/leave/reconnect; Django deduplicates by `(provider, event_id)` and builds `PresenceInterval` rows.
4. On enrollment withdrawal or membership revocation, backend denies new tokens and invokes LiveKit participant removal where feasible.
5. Teacher reviews computed presence evidence alongside any physical roster and finalizes class attendance. Optional recording (`VID-02`, P1) requires explicit consent policy and retention schedule.

---

### Journey 4 — Notes & Homework Lifecycle (`LMS-01`, `LMS-02`) *(Gate G)*
1. Teacher uploads resource via `/files/upload-intents` (MIME/size checked, private S3 tenant prefix, scan/quarantine) and publishes to scoped batch.
2. Student downloads note via short-lived signed URL into account/tenant-partitioned offline storage (with cached entitlement expiry; wiped on logout/revocation).
3. Teacher publishes homework with due date and resubmission policy; student submits own work; teacher reviews, grades, and leaves feedback.
4. Verified Guardian views homework completion/grade status for linked child only (never peer submissions).

---

### Journey 5 — Conventional Timed Quiz / Exam & Result Publication (`EXM-01`, `EXM-02`) *(Gate G)*
1. Teacher builds exam from versioned `QuestionBank` (MCQ, multi-select, T/F, numeric, descriptive) and publishes, freezing `ExamVersion` + `ExamItem` snapshots.
2. Student starts attempt within open window; server sets authoritative deadline (respecting authorized accommodations/extensions) and never returns answer keys.
3. Client performs incremental idempotent autosaves and reconnects seamlessly within deadline; single idempotent submit locks attempt (or server timer expires it).
4. Objective items auto-grade; teacher manually grades descriptive items; authorized role publishes `ResultPublication`.
5. Student and verified Guardian view published results; post-publish changes create audited `ResultRevision` records.

---

### Journey 6 — Manual Fee Ledger, Receipts & Reversals (`FIN-01`, `REP-01`) *(Gate F)*
1. Accountant configures `FeePlan` and student `StudentFeeAgreement` installments; optional `Concession` requires approval.
2. Accountant records manual payment (Cash / manual UPI ref / bank ref — explicitly labeled informational, not gateway-verified) with `Idempotency-Key`.
3. Transactional row-locked DB write creates `Payment`, `PaymentAllocation`, and unique sequential `Receipt` per institute series.
4. Guardian views read-only fee ledger and receipt on Mobile.
5. Corrections occur strictly via approval-gated compensating `Reversal` entries; settled financial records are never deleted.
