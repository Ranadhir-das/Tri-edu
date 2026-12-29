# Role-Based & Scope-Based Access Control (RBAC / ABAC) Matrix

**Document Status:** Finalized Gate C Security Contract  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 3) & Gate E Implementation

---

## 1. Core Authorization Equation

No user holds a global `user.role` for institute permissions. A single `User` identity may hold multiple `InstituteMembership` records across multiple institutes and roles. Every protected request evaluates:

$$\text{Allow} \iff \text{ActiveUser} \land \text{ActiveInstitute} \land \text{ActiveMembership}(\text{user}, \text{institute}) \land \text{HasPermission}(\text{role}, \text{codename}) \land \text{InScope}(\text{ctx}, \text{object})$$

All authorization checks execute server-side across REST API endpoints, domain services, selectors, background workers, exports, file grants, and live room token issuance.

---

## 2. Canonical Scope Levels

| Code | Scope Rule | Enforcement Boundary |
| :--- | :--- | :--- |
| **`GLOBAL`** | Platform operational metadata only (zero default access to tenant academic records) | `Platform Ops` (`is_platform_superadmin` / `is_platform_support`) |
| **`M`** | Full manage within granted tenant/branch/role scope | `Institute Owner`, `Institute Admin`, delegated roles |
| **`B`** | Strictly restricted to `BranchScope` rows linked to active `InstituteMembership` | `Branch Manager`, branch-scoped staff |
| **`A`** | Scoped to assigned batches/subjects/courses (`TeacherAssignment` or delegated academic scope) | `Teacher`, `Academic Coordinator`, `Teaching Assistant` |
| **`O`** | Own identity, own enrollment, own attendance check-in/submissions/attempts/published results | `Student` (and Teacher own staff attendance) |
| **`G`** | Verified linked child only (`GuardianRelationship` with `status='VERIFIED'`, active effective dates, non-restricted flags) | `Guardian` |
| **`R`** | Read-only within indicated scope | Scoped read |
| **`—`** | Denied by default (`403 Forbidden`) | Default posture |

---

## 3. Master Capability Matrix (Aligned to Master Spec Section 3)

| Capability | Platform Ops | Institute Owner / Admin | Branch Manager | Academic Coord. | Accountant | Receptionist *(Custom)* | Teacher | Teaching Asst. *(Delegated)* | Student | Guardian |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Tenant lifecycle, SaaS plans & quotas | M | R own plan | — | — | — | — | — | — | — | — |
| Branches, staff & role grants | — | M *(Owner full; Admin non-Owner)* | B delegated | — | — | — | — | — | — | — |
| Admissions, enrollment & guardian links | — | M | B | A delegated | — | B admissions | R assigned | R assigned | O | G |
| Courses, batches & timetable | — | M | B | M assigned | — | R | A | A R | O R | G R |
| Staff attendance | — | M | B | — | — | O submit | O submit | O submit | — | — |
| Student attendance & corrections | — | M | B | A review | — | — | A record | A draft only | O check-in/R | G R |
| Notes, homework & classes | — | M | B | A review | — | — | A M | A assist | O participate | G summary |
| Question bank & assessment authoring | — | M | B delegated | A M | — | — | A M | — | — | — |
| Exam attempts | — | audit metadata | — | review scoped | — | — | grade assigned | — | O attempt | — |
| Publish & amend results | — | M | B delegated | A delegated | — | — | A draft; publish if granted | — | O published | G published |
| Manual fees, concessions, receipts | — | M | B delegated | — | M scoped | — | — | — | O R | G R |
| Notices | — | M | B | A | finance scoped if granted | B if granted | A | — | O R | G R |
| Reports & exports | operational only | M | B | A | finance only | — | A | — | O R | G R |
| Audit & support | operational audit | tenant audit | B limited | — | finance audit limited | — | O corrections | — | — | — |

---

## 4. Built-In Initial Institute Roles (Seeded Per Institute in Gate E)

1. `INSTITUTE_OWNER` — Full tenant authority, billing/plan visibility, role management, support-grant revocation. At least one active Owner must remain per institute.
2. `INSTITUTE_ADMIN` — Broad operational/academic management; **cannot** assign Owner role, revoke/deactivate an Owner, or grant permissions it does not possess.
3. `BRANCH_MANAGER` — Strictly constrained to assigned `BranchScope` branch(es).
4. `ACADEMIC_COORDINATOR` — Academic catalog, timetable, batch oversight & review within assigned scope.
5. `ACCOUNTANT` — Scoped strictly to manual fee plans, invoices, payments, receipts, arrears, finance reports & finance audit.
6. `RECEPTIONIST` — Custom least-privilege admissions/front-desk template (enquiries, student onboarding, branch notices where granted; zero finance/role/grade authority).
7. `TEACHER` — Scoped strictly to assigned batches/subjects + own work attendance; cannot self-assign batches or access admin routes.
8. `TEACHING_ASSISTANT` — Delegated academic assistance scope; **no** automatic teacher publish/final-grade authority.
9. `STUDENT` — Own records only; cannot create or verify guardian links.
10. `GUARDIAN` — Verified linked child(ren) only; cannot submit exams or join student live rooms by default.

---

## 5. Non-Escalation & Support Access Hard Rules

- **Privilege Delegation Ceiling:** An actor creating or editing a custom role or assigning a role to a membership **cannot grant any permission codename that the actor does not possess** AND **cannot grant non-delegatable permissions** (`is_delegatable_to_custom_staff=False` such as `platform.*`, `tenancy.owner.manage`, `tenancy.role.manage`, `audit.export.platform`).
- **Platform Support Access (`SupportGrant`):** Platform operators have **zero** default read/write access to tenant academic records. A `SupportGrant` must specify `institute_id`, `reason`, `ticket_reference`, `approved_by`, `scope='READ_ONLY'` (by default), `expires_at <= starts_at + 4 hours`, is revocable immediately by Platform Ops or Institute Owner, and tags every accessed action in immutable `AuditEvent`.
- **Institute Suspension & Membership Revocation:** Suspending an institute or deactivating/revoking a membership increments `permission_version` / checks live DB status on every authenticated request, immediately rejecting previously issued sessions and refresh tokens (`403`).
