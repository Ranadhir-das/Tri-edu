# Product Design Direction & Design Token System

**Document Status:** Gate D Design Foundation (Ready for Implementation; Final Visual Acceptance Subject to Owner Review)  
**Aligned With:** `EdTech_Master_Development_Plan.md` v1.0 (Section 10)  
**Skill Verification Disclosure:** Checked active runtime skills and `C:\Users\Windows 11\.gemini\...` on 2026-12-29 — neither `frontend-design` nor `unslop` skills are installed. All design quality, visual restraint, and accessibility criteria are authored and enforced manually without claiming unavailable skill execution.

---

## 1. Visual Identity & Aesthetic Mandate

**Direction:** *Restrained, high-clarity, work-first commercial enterprise EdTech.*

Every surface prioritizes fast reading, unambiguous hierarchy, crisp data tables, explicit form validation, and trustworthy operational state over marketing theatrics.

### Strictly Banned Patterns
- Excessive gradients, neon glow, or glassmorphism overlays.
- Huge rounded cards wrapped around every minor statistic or row.
- Decorative illustrations, meaningless icons, or stock filler imagery.
- Unnecessary animations or layout bounce (strict `prefers-reduced-motion` compliance).
- Fake KPI counters, synthetic progress charts, or marketing slogans inside operational panels.
- Dead buttons or placeholder forms presented as working features.

---

## 2. Canonical Shared Design Tokens (`packages/design-tokens`)

Shared as typed TypeScript tokens (`packages/design-tokens/src/tokens.ts`) and CSS variables (`packages/design-tokens/src/tokens.css` imported by Tailwind CSS v4 `@theme` in Web). Web and Mobile share tokens and semantic rules without forcing identical native/web UI component code.

### 2.1 Color System (WCAG 2.2 AA Verified Contrast)

| Token | Hex | Role | Contrast / Usage |
| :--- | :--- | :--- | :--- |
| `--color-ink-950` | `#0B1324` | Deep ink primary text & headings | 18.4:1 on `#FFFFFF` |
| `--color-navy-900` | `#0F172A` | Primary sidebar / authoritative brand dark surface | 17.4:1 with white text |
| `--color-navy-800` | `#1E293B` | Secondary dark surface / active dark nav hover | High contrast |
| `--color-canvas` | `#F7F8FA` | Clean warm off-white page canvas | Reduces glare |
| `--color-surface` | `#FFFFFF` | Primary working surfaces (tables, forms, drawers) | Crisp separation |
| `--color-surface-subtle` | `#F1F5F9` | Table headers, hover rows, quiet meta containers | Subtle layering |
| `--color-border-default` | `#CBD5E1` | Inputs, primary card borders, table dividers (`1px`) | ≥ 3:1 UI contrast |
| `--color-border-subtle` | `#E2E8F0` | Hairline row dividers | Structural |
| `--color-text-secondary` | `#475569` | Labels, metadata, breadcrumbs | 7.1:1 on `#FFFFFF` |
| `--color-text-muted` | `#64748B` | Captions, timestamps (never for required form labels) | 4.7:1 on `#FFFFFF` |
| `--color-teal-700` | `#0F766E` | **Primary restrained teal accent** (primary CTAs, active indicators) | 5.4:1 with `#FFFFFF` (AA+) |
| `--color-teal-800` | `#115E59` | Primary CTA hover / pressed state | 7.5:1 with `#FFFFFF` (AAA) |
| `--color-teal-50` | `#F0FDFA` | Subtle active tint, selected table row highlight | Paired with `#115E59` |
| `--color-focus-ring` | `#0D9488` | Visible keyboard focus outline (`2px solid`, `2px` offset) | WCAG 2.2 AA Focus Appearance |

### 2.2 Semantic Status Palette (Strictly Functional)

| Status | Text | Background | Border | Meaning |
| :--- | :--- | :--- | :--- | :--- |
| **Success** | `#166534` | `#F0FDF4` | `#BBF7D0` | `ACTIVE`, `VERIFIED`, `CONNECTED`, `HEALTHY` |
| **Warning** | `#92400E` | `#FFFBEB` | `#FDE68A` | `INVITED`, `PENDING`, `GRACE`, `QUOTA_NEAR_LIMIT`, `OFFLINE` |
| **Danger** | `#991B1B` | `#FEF2F2` | `#FECACA` | `SUSPENDED`, `REVOKED`, `FAILED`, `ERROR`, validation errors |
| **Info** | `#1E3A8A` | `#EFF6FF` | `#BFDBFE` | `INFO`, `READ_ONLY_GRANT`, `FUTURE_GATE` notices |
| **Neutral** | `#334155` | `#F1F5F9` | `#CBD5E1` | `INACTIVE`, `ARCHIVED`, `EXPIRED`, `CLOSED` |

### 2.3 Typography, Spacing & Layout Rules
- **Font Stack:** `Inter` (self-hosted / system fallback) + `JetBrains Mono` / `font-variant-numeric: tabular-nums` mandatory for all tables, IDs, counts, dates, timers, and INR figures.
- **Scale:** Page `<h1>` `22px/30px` (`font-semibold` — never oversized marketing hero text), Section `<h2>` `16px/24px`, Body `14px/20px` (Web) / `15px/22px` (Mobile), Table header `12px/16px` medium uppercase (`tracking-wider`).
- **Spacing:** Strict 4px grid (`4, 8, 12, 16, 20, 24, 32`). Border radius: `6px` controls/badges, `8px` surfaces/tables, `10px` dialogs. Crisp `1px` borders preferred over drop shadows.
- **Accessibility:** WCAG 2.2 AA target — full keyboard operability, skip-to-content link, landmark regions (`<nav>`, `<main>`, `<header>`), `aria-invalid` + `aria-describedby` on form errors, `role="alert"` on error banners, `≥ 44×44px` interactive targets on touchscreens.

---

## 3. Core Reusable Web Components (`apps/web/src/components/`)

- **AppShell:** Collapsible dark ink/navy sidebar (`248px`), `56px` sticky header with **Institute & Branch Switcher**, breadcrumb trail, profile/session menu, and responsive mobile drawer.
- **PageHeader:** Breadcrumbs + single `<h1>` + concise description + max 1 primary teal CTA.
- **DataTable:** Search input, filter dropdowns, sortable headers, tabular numeric alignment, explicit pagination bar, and clean horizontal scroll containment.
- **Form Primitives:** Explicit `<label>`, helper text, field-level inline errors mapped directly from API `error.field_errors`, loading submit state.
- **Feedback & Guard States:** `LoadingSkeleton`, `EmptyState` (actionable, zero stock art), `ErrorState` (sanitized message + `request_id` + Retry), `PermissionDenied` (`403` showing current role/institute context + safe return), `ConfirmDialog` (consequence copy + explicit action verb).

---

## 4. Verification Screenshots Checklist (Gate D & E5 Evidence)

Real running screenshots will be captured and verified for:
1. Platform Login (and MFA step).
2. Platform Super Admin Dashboard (real operational counts).
3. Institute Directory (filterable table + pagination).
4. Institute Onboarding / Creation Form.
5. Institute Administrator Dashboard (branches, staff, plan/quotas).
6. Teacher Web Dashboard (role-scoped shell + honest empty states).
7. Permission Denied (`403`) & responsive narrow viewport.
8. Teacher, Student & Guardian Mobile Home views (explicitly labeled as native build screenshot vs. Expo web/design preview depending on build environment).
