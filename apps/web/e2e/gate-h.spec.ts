import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/evidence/screenshots/gate-h");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || "DemoPass!2026#Safe";
const TEACHER_EMAIL = "teacher.a@demo.edtech.local";
const STUDENT_EMAIL = "student.a1@demo.edtech.local";
const GUARDIAN_EMAIL = "guardian.a1@demo.edtech.local";

test.describe("Gate H LiveKit Interactive Classrooms Browser E2E Verification", () => {
  test("verifies teacher host studio, student join/hand/chat/reconnect, attendance reconciliation, and guardian 403 block", async ({
    browser,
  }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await context.newPage();

    // ------------------------------------------------------------------
    // PART 1: TEACHER — Live Classrooms Directory, Studio & Attendance Reconciliation
    // ------------------------------------------------------------------
    await page.goto("/login");
    await page.fill("#email", TEACHER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    // 01. Live Classrooms Directory (honest transport mode banner + seeded LIVE & ENDED rooms)
    await page.goto("/institute/live-classes");
    await expect(page.getByRole("heading", { name: /live interactive classrooms/i })).toBeVisible();
    await expect(page.getByText(/local contract simulation/i).first()).toBeVisible();
    await expect(page.getByText(/physics live doubt & rotational dynamics/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-teacher-live-classrooms-list.png"),
      fullPage: true,
    });

    // 02. Open Teacher Host Studio for active LIVE room, mint host token & verify recording gate
    const liveCard = page.locator("div.rounded-xl", { hasText: /physics live doubt & rotational dynamics/i }).first();
    await liveCard.getByRole("link", { name: /open host studio/i }).click();
    await page.waitForURL("**/institute/live-classes/**");
    const liveRoomUrl = page.url();

    await expect(page.getByText(/host classroom stage & media controls/i)).toBeVisible();
    await page.getByRole("button", { name: /mint host token & connect|refresh short-lived token/i }).click();
    await expect(page.getByText(/opaque identity \(zero pii\)/i)).toBeVisible();

    // Verify recording egress gate refuses cleanly with explicit backend error
    await page.getByRole("button", { name: /recording \(deferred t-h03\)/i }).click();
    await expect(page.getByText(/recording gate enforced/i)).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-teacher-live-studio-active.png"),
      fullPage: true,
    });

    // 03. Open COMPLETED Hybrid Workshop -> Verify Honest Duration Attendance Reconciliation -> Apply to Draft
    await page.goto("/institute/live-classes");
    const endedCard = page
      .locator("div.rounded-xl", { hasText: /physics hybrid problem workshop/i })
      .first();
    await endedCard.getByRole("link", { name: /review & reconcile/i }).click();
    await page.waitForURL("**/institute/live-classes/**");
    await expect(page.getByText(/online attendance reconciliation \(duration-verified\)/i)).toBeVisible();
    await expect(page.getByText(/78\.33%/i).first()).toBeVisible();
    const applyBtn = page.getByRole("button", { name: /apply to draft register/i });
    if (await applyBtn.isVisible()) {
      await applyBtn.click();
      await expect(page.getByText(/written to draft attendance register/i)).toBeVisible();
    }
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-teacher-attendance-reconcile.png"),
      fullPage: true,
    });

    // Sign out Teacher
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // ------------------------------------------------------------------
    // PART 2: STUDENT — Eligible Live Classrooms, Join, Raise Hand, Chat, Reconnect & Responsive Check
    // ------------------------------------------------------------------
    await page.fill("#email", STUDENT_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/student/learn");
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    // 04. Student Live Classrooms List
    await page.goto("/student/live-classes");
    await expect(page.getByRole("heading", { name: /my live classrooms/i })).toBeVisible();
    await expect(page.getByText(/physics live doubt & rotational dynamics/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-student-live-classrooms-list.png"),
      fullPage: true,
    });

    // 05. Student Joins Live Classroom -> Opaque ID -> Raise Hand -> Chat -> Reconnect
    await page.getByRole("link", { name: /enter classroom & pre-join check/i }).first().click();
    await page.waitForURL("**/student/live-classes/**");
    await page.getByRole("button", { name: /^join live class$/i }).click();
    await expect(page.getByText(/opaque id: m_/i)).toBeVisible();

    // Raise hand with note (idempotent if already raised on rerun)
    const raiseInput = page.getByPlaceholder(/optional short doubt topic/i);
    if (await raiseInput.isVisible()) {
      await raiseInput.fill("Could we review rolling without slipping?");
      await page.getByRole("button", { name: /^raise hand$/i }).click();
      await expect(page.getByText(/your hand is raised/i)).toBeVisible();
    }

    // Post moderated classroom chat
    const chatBox = page.getByPlaceholder(/ask a classroom question/i);
    await chatBox.fill("Thank you ma'am — clear on parallel axis derivation!");
    await page.getByRole("button", { name: /^send$/i }).click();
    await expect(page.getByText(/clear on parallel axis derivation/i).first()).toBeVisible();

    // Reconnect button mints fresh token cleanly
    await page.getByRole("button", { name: /reconnect/i }).click();
    await expect(page.getByText(/reconnected with a fresh short-lived livekit token/i)).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-student-live-classroom-joined.png"),
      fullPage: true,
    });

    // 06. Mobile-Width Responsive Check (390x844) with zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
    );
    expect(noOverflow).toBe(true);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-student-live-mobile-width.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 1366, height: 860 });

    // Sign out Student
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // ------------------------------------------------------------------
    // PART 3: TEACHER MODERATION — See Student Roster, Call On Raised Hand & Audit Trail
    // ------------------------------------------------------------------
    await page.fill("#email", TEACHER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");

    await page.goto(liveRoomUrl);
    await expect(page.getByText(/aarav das/i).first()).toBeVisible();
    const callOnBtn = page.getByRole("button", { name: /^call on$/i }).first();
    if (await callOnBtn.isVisible()) {
      await callOnBtn.click();
    }
    await expect(page.getByText(/immutable moderation log/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-teacher-studio-moderation-hands.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // ------------------------------------------------------------------
    // PART 4: GUARDIAN — Strictly Denied Live Classroom Join (403)
    // ------------------------------------------------------------------
    await page.fill("#email", GUARDIAN_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1000);

    await page.goto("/student/live-classes");
    await expect(page.getByText(/403 — Access Denied/i).first()).toBeVisible();
    await expect(page.getByText(/guardians cannot join or manage live classroom rooms/i).first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-guardian-live-room-denied.png"),
      fullPage: true,
    });

    await context.close();
  });
});
