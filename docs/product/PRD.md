# Product Requirements Document (PRD)

**Product Temporary Internal Name:** `edtech-platform` *(Final commercial branding to be decided later)*  
**Authoritative Source:** `EdTech_Master_Development_Plan.md` v1.0 (29 December 2026)  
**Document Status:** Approved Gate B / Finalized Gate C Scope Baseline  
**Dedicated Workspace:** `E:\edtech-platform\`

---

## 1. Approved Product Vision & Confirmed Scope

`edtech-platform` is a greenfield, commercial, multi-tenant **Coaching ERP + Learning Management System (LMS) + Live Interactive Classroom** SaaS platform for coaching institutes, teachers, students, and verified parents/guardians.

### Confirmed Product Decisions (Locked)
- Commercial multi-tenant SaaS supporting multiple independent coaching institutes.
- Multi-branch support per institute from day one.
- Android and iOS mobile applications (Expo Development Builds).
- Dedicated browser panels for Platform Super Admin, Institute Administration/Staff, and Teachers.
- Isolated mobile experiences for Teachers, Students, and Verified Guardians.
- Physical, online, and hybrid classes with live interactive classrooms (LiveKit).
- **Manual fee management in MVP (`FIN-01`)**; online payment gateways deferred (`PAY-01`).
- **Conventional quizzes and examinations in MVP (`EXM-01`, `EXM-02`)**; AI features deferred (`AI-01`).
- Initial design target of **1,000–10,000 registered students**.
- Premium, calm, restrained, accessible enterprise interface design (WCAG 2.2 AA web target).

---

## 2. Authoritative Requirement Matrix (Master Spec v1.0)

`P0` = Required for MVP (Gates E–I) | `P1` = Follow-on after core pilot | `P2` = Deferred (Gate J, separate approval required).

| Req ID | Priority | Gate | Requirement | Acceptance Criteria |
| :--- | :---: | :---: | :--- | :--- |
| **ID-01** | P0 | E | Identity & account lifecycle | Invite, verify, sign in, recover, revoke sessions, deactivate membership; privileged MFA; server-validated active tenant selection. |
| **TEN-01** | P0 | E | SaaS tenant & branch management | Platform ops provision isolated institutes, configure manual plans/limits, activate/suspend with audited lifecycle; branch scopes enforced. |
| **ADM-01** | P0 | F | Admissions & directory | Capture enquiries & convert to student without duplicate identity; bulk import dry-run, row errors & audit; link verified guardian. |
| **ACA-01** | P0 | F | Academic structure | Academic years, courses, subjects, batches, teacher assignments, enrollments & historical transfers; conflict-aware timetable. |
| **CLS-01** | P0 | F | Class sessions | Schedule, reschedule, cancel, start & finish physical, online or hybrid sessions; notify affected users; prevent teacher/room conflicts. |
| **ATT-01** | P0 | F | Student & staff attendance | Separate staff work & student class records; optional rotating QR, manual teacher verification, online presence evidence, correction history; zero duplicates. |
| **FIN-01** | P0 | F | Manual fee management | Fee plans, installments, approval-gated concessions, offline cash/UPI/bank ref recording, allocations, unique receipts, arrears & compensating reversals; reconcile totals. No gateway. |
| **COM-01** | P0 | F | Notices & notifications | Audience targeting, in-app inbox, push delivery, read state, preferences & outbox retry; sensitive details excluded from lock-screen payloads. |
| **REP-01** | P0 | F | Reports & exports | Attendance, marks, dues & enrollment reports filtered by authorization; tenant-scoped async exports & audit. |
| **LMS-01** | P0 | G | Learning resources | Draft/publish/archive scoped notes & recordings; private uploads/downloads; file validation, offline cache & entitlement revocation. |
| **LMS-02** | P0 | G | Homework | Assigned audience, due date, submission, resubmission policy, feedback & grade; students see only own work. |
| **EXM-01** | P0 | G | Question bank & quizzes | MCQ, multi-select, true/false, numeric & descriptive questions; versioned snapshots; timed attempts, autosave, idempotent submit & manual grading. |
| **EXM-02** | P0 | G | Results | Draft, review, publish & audited correction; zero answer leakage before configured release; guardian sees only published child results. |
| **MOB-01** | P0 | E/G/I | Android & iOS application | Teacher, student & guardian navigation; secure credentials, authorized deep links, downloaded notes & safe sync; physical-device tests on both platforms. |
| **VID-01** | P0 | H | Live teaching | Short-lived scoped LiveKit room tokens, teacher controls, join/leave, reconnect, moderated interaction & signed webhooks; physical & remote attendance reconciled. |
| **OPS-01** | P0 | E/I | Platform operations | Manual SaaS plan assignment, tenant quotas, operational health, audited support access, backup/restore, audit logs & runbooks. |
| **VID-02** | P1 | H2 | Recordings & large broadcasts | Consent & retention policy, private playback, failure handling; separate HLS broadcast capacity design where needed. |
| **AI-01** | P2 | J | AI-assisted learning & integrity | Separate approval, privacy impact assessment, human review, accessibility & appeal; zero automatic sanctions. |
| **PAY-01** | P2 | J | Payment gateway & SaaS billing | Signed verified webhooks, reconciliation, idempotency, refunds & approval; excluded from MVP. |

---

## 3. Explicit MVP Exclusions (Non-Goals)

Excluded from MVP and strictly deferred unless formally amended via ADR + Change Log:
- AI proctoring, facial/gaze surveillance, and AI tutoring.
- Automated payment gateway collection & automated SaaS subscription charging.
- Commercial marketplace, teacher payroll processing, biometric attendance hardware, and continuous GPS location tracking.
- Public social feeds and unrestricted peer-to-peer private messaging.
- Per-institute white-label native mobile builds.
- Guaranteed large-scale one-way webinar broadcasts (>100 viewers per room) without separate HLS capacity validation.
- Offline high-stakes exam execution.

---

## 4. Open Decisions (Non-Blockers to Gate E Foundation)

1. Final commercial product name, domain, and brand identity.
2. Initial pilot coaching institute profile and launch team capacity.
3. Self-hosted vs. managed LiveKit and S3 storage vendor selection (before Gate G/H).
4. Final measured production concurrency and finance/exam PITR RPO/RTO thresholds (before Gate I).
5. P1 recording consent wording and retention duration.
6. Custom admission fields and bulk CSV import column schema (before Gate F).
7. Default attendance threshold rules and correction approval tiers (before Gate F).
8. Manual fee receipt numbering format and GST/tax display requirements (before Gate F).
9. Localization rollout (English first; Hindi/Bengali i18n readiness).
10. Formal Indian DPDP privacy & retention schedule reviewed with qualified legal counsel prior to production launch.
