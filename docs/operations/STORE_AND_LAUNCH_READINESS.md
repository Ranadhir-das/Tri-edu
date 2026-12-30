# Mobile Store Compliance & Commercial Launch Go/No-Go Checklist (Gate I — T-I02)

**Document Version:** 1.0 (Gate I Release & Store Readiness Pack)  
**Commercial Brand & Dev App Identifiers (`apps/mobile/app.config.ts`):** **Tri - Edu** · `com.triedu.app.dev` (`triedu://`) — **Replace `.dev` suffix with final production bundle/package ID (`com.triedu.app`) before store submission.**

---

## 1. Google Play Store (Android) Readiness Checklist

- [x] **Minimal Permissions:** No continuous GPS, SMS read, contacts read, or background camera/mic surveillance declared in `apps/mobile/app.config.ts`.
- [x] **Secure Credential Storage:** Uses `expo-secure-store` exclusively (zero tokens in `AsyncStorage`); account/institute/membership-partitioned offline cache wipes on logout and membership switch.
- [x] **Deep-Link Role Guard:** Unauthorized and cross-role deep links (including Guardian access to `/exam`, `/attempt`, `/live-class`) are blocked client-side and server-side.
- [x] **Commercial App Name & Dev Identifiers Configured:** Branded as **Tri - Edu** (`slug: tri-edu`, `scheme: triedu`, `com.triedu.app.dev`). Replace `.dev` suffix and finalize production adaptive icon & splash artwork before store submission.
- [ ] **Physical Device & Android 14/15/16 Build Verification (`T-G06`):** Build signed Expo Development & Production AAB via authorized EAS Build or local release keystore; execute Maestro E2E, offline cache revocation, screen-reader (TalkBack), and dynamic font scaling checks on mid-range Android hardware.
- [ ] **Play Console Data Safety & Families/Minors Declaration:** Complete Google Play Data Safety form accurately (academic/account data encrypted in transit, deletion/anonymization request URL, no third-party ad SDKs) and upload counsel-approved Privacy Policy URL.
- [ ] **Google Play App Signing Custody:** Generate upload key in organization-owned secure vault (never commit keystores to Git).

---

## 2. Apple App Store (iOS) Readiness Checklist

- [x] **SDK & Expo Development Build Compatibility:** `expo==58.1.5`, `expo-router==58.1.2`, `expo-secure-store==58.0.4`, `expo config --type public --json` exits `0`, tablet layout flag enabled (`supportsTablet: true`).
- [x] **Zero Private/Undocumented APIs & Zero Invasive Proctoring:** Conventional timed assessments only; zero hidden recording or device fingerprinting.
- [ ] **Apple Developer Program & EAS macOS Build (`T-G06`):** Provision organization Apple Developer account, production Bundle ID, APNs push key, and build signed IPA via macOS / authorized EAS Build.
- [ ] **Physical iOS Verification:** Verify Keychain persistence (`expo-secure-store`), VoiceOver accessibility, dynamic text scaling, LiveKit audio/video permissions prompts (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription` once native LiveKit WebRTC SDK is linked), and lock-screen push redaction on real iOS hardware.
- [ ] **App Store Connect Review Preparation:** Provide Privacy Nutrition Labels, counsel-approved Privacy Policy URL, account deletion/request workflow documentation (Guideline 5.1.1(v)), and sandbox demo reviewer credentials (Teacher, Student, Guardian).

---

## 3. Commercial Launch Go / No-Go Gate Matrix

> **Release Policy:** Commercial launch requires **100% GREEN** across all Mandatory Release Blockers below. No blocker may be waived silently.

| Category | Gate Criterion | Current Status | Blocking Commercial Launch? |
| :--- | :--- | :---: | :---: |
| **Core Backend & Multi-Tenant RLS** | Clean PG18 migrations (`41`), `93` RLS tables, `173` composite FKs, `23` append-only triggers, `edtech_app` `NOBYPASSRLS`, `49/49` pytest (incl. 6-journey UAT & prod fail-closed matrix) | **PASS (Verified Locally)** | Cleared |
| **Static Analysis, Audits & Secrets** | `ruff` (`0`), `mypy` (`0`), `bandit` (`0`), `eslint` (`0`), `tsc` (`4/4`), `pip-audit` (`0`), `pnpm audit` (`0`), OpenAPI 3.1 (`0` warnings), secret scan (`0`) | **PASS (Verified Locally)** | Cleared |
| **Web Functional & Browser E2E** | `47/47` Next.js routes built, Playwright E2E across Gates E–H, visually inspected screenshots across desktop & `390×844` mobile web | **PASS (Locally)** / **Owner Visual Sign-off (`T-D01`) Pending** | Requires Owner Sign-Off |
| **Staging Infrastructure Verification** | External S3 + ClamAV (`T-G01`), Valkey + Celery distributed worker (`T-F06`), LiveKit SFU cluster + `lk load-test` 4×100 media run (`T-H01`/`T-H02`), multi-worker Gunicorn + PgBouncer staging capacity run (`T-I01`) | **PENDING STAGING INFRA** | **YES — Mandatory Before Launch** |
| **Physical Mobile Builds (`T-G06`)** | Signed Android AAB & iOS IPA verified on physical devices + Maestro E2E + TalkBack/VoiceOver | **BLOCKED (No AVD/Device/macOS/EAS)** | **YES — Mandatory Before Launch** |
| **Legal, DPDP & Commercial Brand (`T-I02`)** | Final commercial name/domain, qualified legal counsel DPDP review & Privacy Policy/DPA sign-off, Play/App Store submission approval, explicit Owner Launch Sign-Off | **PENDING OWNER & LEGAL** | **YES — Mandatory Before Launch** |
