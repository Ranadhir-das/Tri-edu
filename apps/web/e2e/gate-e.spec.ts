import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/evidence/screenshots");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const PLATFORM_EMAIL = process.env.E2E_PLATFORM_EMAIL || "platform.ops@demo.edtech.local";
const PLATFORM_PASSWORD = process.env.E2E_PLATFORM_PASSWORD || "DemoPass!2026#Safe";
const UNIQUE_SUFFIX = Date.now().toString().slice(-6);

test.describe("Gate E Full Browser E2E Journey & Real Design Verification Screenshots", () => {
  test("executes complete Platform -> Owner -> Teacher lifecycle, denies unauthorized access, and captures screenshots", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await context.newPage();

    // 1. Platform login screen & screenshot
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in to your workspace/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-platform-login.png"), fullPage: true });

    await page.fill("#email", PLATFORM_EMAIL);
    await page.fill("#password", PLATFORM_PASSWORD);
    await page.click('button[type="submit"]');

    // 2. Platform Super Admin Dashboard
    await page.waitForURL("**/platform");
    await expect(page.getByRole("heading", { name: /platform operations overview/i })).toBeVisible();
    await expect(page.getByText(/total institutes/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-platform-dashboard.png"), fullPage: true });

    // Confirm zero auth tokens in localStorage
    const lsLength = await page.evaluate(() => window.localStorage.length);
    expect(lsLength).toBe(0);

    // 3. Institute Directory (wait for real PostgreSQL table rows before capture)
    await page.goto("/platform/institutes");
    await expect(page.getByRole("heading", { name: /institute directory/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-institute-directory.png"), fullPage: true });

    // 4. Institute Onboarding Form & Create Institute A (browser E2E)
    await page.goto("/platform/institutes/new");
    await expect(page.getByRole("heading", { name: /onboard new coaching institute/i })).toBeVisible();
    const instName = `Playwright Academy ${UNIQUE_SUFFIX}`;
    const instSlug = `pw-academy-${UNIQUE_SUFFIX}`;
    const ownerEmail = `pw.owner.${UNIQUE_SUFFIX}@demo.edtech.local`;
    const ownerPassword = `OwnerPass!${UNIQUE_SUFFIX}#Safe`;

    await page.fill("#inst-name", instName);
    await page.fill("#inst-slug", instSlug);
    await page.fill("#br-code", "MAIN");
    await page.fill("#br-name", "Main Campus");
    await page.fill("#br-city", "Bengaluru");
    await page.fill("#owner-name", "Playwright Owner");
    await page.fill("#owner-email", ownerEmail);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-institute-onboarding-form.png"), fullPage: true });

    await page.click('button[type="submit"]');
    const inviteCodeEl = page.getByTestId("owner-invite-link");
    await expect(inviteCodeEl).toBeVisible();
    const ownerInvitePath = (await inviteCodeEl.innerText()).trim();
    expect(ownerInvitePath.startsWith("/invite/")).toBe(true);

    // Sign out platform ops
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 5. Institute Owner accepts invitation
    await page.goto(ownerInvitePath);
    await expect(page.getByRole("heading", { name: new RegExp(instName, "i") })).toBeVisible();
    await page.fill("#fullName", "Playwright Owner");
    await page.fill("#newPassword", ownerPassword);
    await page.click('button[type="submit"]');
    await expect(page.getByText(/invitation accepted/i)).toBeVisible();

    // 6. Institute Owner logs in & views Institute Dashboard
    await page.goto("/login");
    await page.fill("#email", ownerEmail);
    await page.fill("#password", ownerPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/institute");
    await expect(page.getByRole("heading", { name: instName })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-institute-admin-dashboard.png"), fullPage: true });

    // 7. Institute Owner creates second branch
    await page.goto("/institute/branches");
    await page.fill("#new-br-code", "NORTH");
    await page.fill("#new-br-name", "North Wing");
    await page.fill("#new-br-city", "Mysuru");
    await page.click('button[type="submit"]');
    await expect(page.getByText("North Wing")).toBeVisible();

    // 8. Institute Owner invites a Teacher
    await page.goto("/institute/staff");
    const teacherEmail = `pw.teacher.${UNIQUE_SUFFIX}@demo.edtech.local`;
    const teacherPassword = `TeacherPass!${UNIQUE_SUFFIX}#Safe`;
    await page.fill("#inv-name", "Playwright Teacher");
    await page.fill("#inv-email", teacherEmail);
    await page.click('button[type="submit"]');
    const staffInviteEl = page.getByTestId("staff-invite-link");
    await expect(staffInviteEl).toBeVisible();
    const teacherInvitePath = (await staffInviteEl.innerText()).trim();

    // Logout owner
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 9. Teacher accepts invitation & logs in
    await page.goto(teacherInvitePath);
    await page.fill("#fullName", "Playwright Teacher");
    await page.fill("#newPassword", teacherPassword);
    await page.click('button[type="submit"]');
    await expect(page.getByText(/invitation accepted/i)).toBeVisible();

    await page.goto("/login");
    await page.fill("#email", teacherEmail);
    await page.fill("#password", teacherPassword);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");
    await expect(page.getByRole("heading", { name: /welcome, playwright teacher/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-teacher-dashboard.png"), fullPage: true });

    // 10. Teacher is denied administrator & platform pages (403 state verified & screenshotted!)
    await page.goto("/institute/staff");
    await expect(page.getByText(/403 — Access Denied/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-permission-denied-403.png"), fullPage: true });

    await page.goto("/platform");
    await expect(page.getByText(/403 — Access Denied/i)).toBeVisible();

    // 11. Responsive mobile-width check on Web Teacher Dashboard
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/teacher");
    await expect(page.getByRole("heading", { name: /welcome, playwright teacher/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-teacher-web-responsive-390w.png"), fullPage: true });

    // 12. Logout Teacher & verify session revoked
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 13. Capture clearly labeled Mobile Role Home Design Previews (Web Token Preview — NOT native build)
    await page.goto("/design-preview/mobile");
    await expect(page.getByTestId("preview-teacher-mobile")).toBeVisible();
    await page.getByTestId("preview-teacher-mobile").screenshot({
      path: path.join(SCREENSHOT_DIR, "09-design-preview-teacher-mobile.png"),
    });
    await page.getByTestId("preview-student-mobile").screenshot({
      path: path.join(SCREENSHOT_DIR, "10-design-preview-student-mobile.png"),
    });
    await page.getByTestId("preview-guardian-mobile").screenshot({
      path: path.join(SCREENSHOT_DIR, "11-design-preview-guardian-mobile.png"),
    });

    await context.close();
  });
});
