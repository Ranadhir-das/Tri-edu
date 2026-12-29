# Screen Inventory & Navigation Map

**Document Status:** Approved Gate B / Gate D Reference  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 4) & Gate E Scope

> **Truthfulness Rule:** Gate E screens connect to live Django `/api/v1/` APIs. Screens owned by Gates F–H are explicitly marked as future gate items and are NOT implemented as fake forms or placeholder dashboards.

---

## 1. Platform Web Console (`/platform/*`)

| Route | Screen | Owner Gate | Key Interactive Capabilities |
| :--- | :--- | :---: | :--- |
| `/login` | Unified Login & TOTP MFA Verification | **Gate E** | Email/password login, HttpOnly cookie + CSRF session, TOTP/recovery code challenge |
| `/platform` | Platform Operational Overview | **Gate E** | Real counts (active/suspended institutes, branches, memberships, active plans/support grants — zero student data, zero fake KPIs) |
| `/platform/institutes` | Institute Directory | **Gate E** | Search, status filter, pagination, quick status badges, link to create wizard & detail |
| `/platform/institutes/new` | Create Institute Wizard | **Gate E** | Institute name, slug, timezone, initial branch, SaaS plan, manual quotas, invite initial owner |
| `/platform/institutes/[id]` | Institute Detail & Controls | **Gate E** | Branch summary, plan/quota editor, activate/suspend confirmation dialog, invite owner, support grants |
| `/platform/plans` | SaaS Plan Management | **Gate E** | View & create/edit manual SaaS plans and default quotas |
| `/platform/support-grants` | Audited Support Access Grants | **Gate E** | Create time-limited, reasoned, read-only support grants; revoke active grants |
| `/platform/audit` | Platform Operational Audit Log | **Gate E** | Filterable, paginated immutable operational audit stream |
| `/platform/health` | System Health & Readiness | **Gate E** | Live DB/app readiness probe view |
| `/account` | Profile, MFA & Sessions | **Gate E** | Manage own MFA enrollment/recovery codes, view/revoke active sessions, logout |

---

## 2. Institute Web Workspace (`/institute/*`)

| Route | Screen | Owner Gate | Key Interactive Capabilities |
| :--- | :--- | :---: | :--- |
| `/invite/[token]` | Invitation Acceptance | **Gate E** | Validate expiring token, create strong password, activate membership |
| `/reset-password` | Password Recovery & Reset | **Gate E** | Request reset token & complete password reset |
| `/select-membership` | Institute & Role Switcher | **Gate E** | Server-validated active membership & branch selection |
| `/institute` | Institute Operational Overview | **Gate E** | Real institute branch count, active staff/member counts, current SaaS plan & quota meters, onboarding checklist |
| `/institute/branches` | Branch Management | **Gate E** | Create, edit, activate/deactivate branches; search & filter |
| `/institute/staff` | Staff Directory & Invitations | **Gate E** | Search/filter members, invite staff with permitted role + branch scopes, activate/deactivate memberships |
| `/institute/roles` | Role & Permission Matrix | **Gate E** | View 10 built-in roles, create/edit custom roles with non-escalation ceiling enforced |
| `/institute/settings` | Institute Profile & Settings | **Gate E** | Edit display name, timezone, currency, operational preferences; view active SaaS subscription |
| `/institute/audit` | Institute Audit History | **Gate E** | Filterable, paginated tenant-scoped audit trail |
| `/institute/admissions` | Enquiries, Students, Bulk Import & Guardian Verification | Gate F | Deferred to Gate F |
| `/institute/academics` | Academic Years, Courses, Subjects, Batches, Timetable & Sessions | Gate F | Deferred to Gate F |
| `/institute/attendance` | Staff & Student Attendance Registers + Corrections | Gate F | Deferred to Gate F |
| `/institute/fees` | Manual Fee Plans, Ledgers, Receipts, Concessions & Reversals | Gate F | Deferred to Gate F |
| `/institute/notices` & `/reports` | Notices, Inbox, Reports & Audited Exports | Gate F | Deferred to Gate F |
| `/institute/lms` & `/assessments` | Resources, Homework, Question Bank, Exams, Grading & Results | Gate G | Deferred to Gate G |
| `/institute/live` | Live Classroom Launch & Moderation | Gate H | Deferred to Gate H |

---

## 3. Teacher Web Workspace (`/teacher/*`)

| Route | Screen | Owner Gate | Key Interactive Capabilities |
| :--- | :--- | :---: | :--- |
| `/teacher` | Teacher Dashboard Shell | **Gate E** | Real authenticated teacher profile, active institute/branch context, institute switcher, honest empty states for upcoming Gate F/G classes & tasks |
| `/teacher/account` | Teacher Account & Sessions | **Gate E** | Profile, MFA, active session revocation, logout |
| `/teacher/classes`, `/attendance`, `/tasks`, `/assessments` | Future Academic Navigation Targets | Gate F–H | Explicitly labeled as scheduled for Gate F/G/H — zero fake classes or numbers |

---

## 4. Shared Mobile Application (`apps/mobile` — Isolated Role Modes)

### Shared Auth & Context Screens (Gate E — Live API Connected)
- `SignInScreen` (real `/api/v1/auth/mobile/login`, SecureStore credentials, rate-limit & network error states)
- `MfaChallengeScreen` (TOTP / recovery code when required)
- `MembershipSelectorScreen` (switch authorized institute & role)
- `SessionExpiredBanner` & `UnauthorizedDeepLinkScreen` (rejects unauthorized deep links cleanly)

### Teacher Mobile Tabs (Section 5.5)
1. **Today** — Authenticated context, honest Gate E empty state for daily schedule/check-in (live data in Gate F)
2. **Classes** — Assigned batches/classes (Gate F/H)
3. **Tasks** — Homework review & grading queue (Gate G)
4. **Students** — Assigned roster overview (Gate F)
5. **More** — Live profile, active institute/role switcher, session info, logout (Gate E)

### Student Mobile Tabs (Section 5.5)
1. **Today** — Authenticated context, honest Gate E empty state for next class & schedule (Gate F/H)
2. **Classes** — Enrolled classes & live join (Gate F/H)
3. **Learn** — Resources, offline downloads & homework (Gate G)
4. **Results** — Quizzes & published results (Gate G)
5. **More** — Live profile, membership switcher, read-only fees link (Gate F), logout (Gate E)

### Guardian Mobile Tabs (Section 5.5)
1. **Home** — Authenticated guardian shell, verified child switcher placeholder (Gate F live links), summary empty state
2. **Attendance** — Linked child attendance history (Gate F)
3. **Progress** — Published results & homework status (Gate G)
4. **Fees** — Read-only fee ledger & receipts (Gate F)
5. **More** — Live profile, membership switcher, logout (Gate E)
