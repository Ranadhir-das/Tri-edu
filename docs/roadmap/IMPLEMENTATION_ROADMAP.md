# Implementation Roadmap & Repository Layout (Gate C Finalized)

**Document Status:** Finalized Gate C Plan  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Sections 5 & 12)  
**Dedicated Workspace:** `E:\edtech-platform\` (Git `main`, local-only; no GitHub push authorized)

---

## 1. Authorized Monorepo Layout

```text
edtech-platform/
├── apps/
│   ├── web/                       # Next.js 16 + TypeScript + Tailwind CSS v4 (Platform, Institute, Teacher)
│   └── mobile/                    # Expo SDK 58 + React Native + Expo Router (Teacher, Student, Guardian)
├── backend/
│   ├── config/                    # Split settings (base, development, test, production), urls, celery, wsgi/asgi
│   ├── modules/                   # Modular Django 5.2 LTS monolith (13 domain modules + common)
│   └── tests/                     # PostgreSQL 18 unit, integration, RLS, security & E2E suites
├── packages/
│   ├── api-client/                # OpenAPI 3.1 generated TypeScript types + typed fetch client
│   └── design-tokens/             # Shared ink/navy, neutral, restrained teal tokens (CSS + TS)
├── infrastructure/
│   ├── docker/                    # Docker Compose (Postgres 18, Valkey, MinIO, Mailpit, LiveKit) & PG init SQL
│   └── deployment/                # Environment & deployment templates (no remote provisioning executed)
├── scripts/                       # Local DB, bootstrap, OpenAPI export & dev startup PowerShell scripts
├── docs/                          # 14 reconciled product, architecture, security, design, QA & ops docs
└── .github/workflows/             # CI pipelines (backend, web, mobile, contract-sync, secret-scan)
```

---

## 2. Gated Execution Roadmap (Gates A through J)

| Gate | Scope | Authorized Now? | Exit Evidence |
| :---: | :--- | :---: | :--- |
| **A** | Read-only environment & workspace audit | Completed | Workspace, conflict check, runtimes, DB, Android/iOS & skill audit |
| **B** | Product scope, journeys, screens, RBAC & tracker | Completed | 14 reconciled docs aligned to Master Spec v1.0 |
| **C** | Technical architecture, ERD, RLS, API contracts, Threat Model | **Authorized (Checkpoint C)** | Finalized Gate C contracts & verified DB dual-role setup |
| **D** | Design tokens, reusable accessible UI kit & visual verification | **Authorized (Checkpoint D)** | Shared tokens (`packages/design-tokens`), reusable Web/Mobile UI & screenshots |
| **E** | Foundation (E1 scaffold, E2 identity/MFA, E3 tenancy/RBAC/RLS, E4 connected Web/Mobile, E5 security & E2E) | **Authorized (Checkpoints E1–E5)** | Working local app, 18 security tests, 18-step Playwright E2E, full quality gates |
| **F** | Coaching ERP (admissions, academics, timetable, sessions, attendance, manual fees, notices, reports) | Next Gate (await approval) | Real persistence, manual ledger reconciliation & Playwright E2E |
| **G** | LMS, homework, exams/results, guardian views, mobile offline sync & Android/iOS physical tests | Future | Physical Android + iOS builds, Maestro & offline conflict verification |
| **H** | Live teaching (`VID-01` LiveKit + attendance reconciliation + pilot load test; `VID-02` P1 recordings gated) | Future | Live room auth, signed webhooks & 4×100 load-test report |
| **I** | Release readiness (UAT, security review, backup/restore drill, capacity benchmark, DPDP legal sign-off) | Future | Written launch & store approval |
| **J** | Advanced deferred releases (`PAY-01` payment gateways/automated SaaS billing, `AI-01` privacy-assessed AI) | Deferred | Separate scope & PIA approval per capability |
