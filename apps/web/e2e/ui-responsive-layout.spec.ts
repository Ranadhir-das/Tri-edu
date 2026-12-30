import { test, expect, Page } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/evidence/screenshots/ui-redesign");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || "DemoPass!2026#Safe";

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const metrics = await page.evaluate(() => ({
    docScrollW: document.documentElement.scrollWidth,
    docClientW: document.documentElement.clientWidth,
    bodyScrollW: document.body.scrollWidth,
    bodyClientW: document.body.clientWidth,
  }));
  expect(
    metrics.docScrollW,
    `Horizontal overflow detected on ${routeLabel}: scrollWidth=${metrics.docScrollW}, clientWidth=${metrics.docClientW}`,
  ).toBeLessThanOrEqual(metrics.docClientW + 2);
}

async function assertFixedShellAndScrollableMain(page: Page, routeLabel: string) {
  const res = await page.evaluate(() => {
    const header = document.querySelector("header");
    const footer = document.querySelector("footer");
    const main = document.querySelector("main#main-content");
    if (!header || !footer || !main) {
      return { ok: false, reason: "Missing header, footer, or main#main-content" };
    }
    const beforeHeader = header.getBoundingClientRect().top;
    const beforeFooter = footer.getBoundingClientRect().bottom;
    const mainStyle = window.getComputedStyle(main);

    // Scroll main down if scrollable
    const prevScrollTop = main.scrollTop;
    main.scrollTop = 240;
    const afterHeader = header.getBoundingClientRect().top;
    const afterFooter = footer.getBoundingClientRect().bottom;
    const didMainScroll = main.scrollHeight > main.clientHeight ? main.scrollTop > prevScrollTop : true;
    main.scrollTop = 0;

    return {
      ok: true,
      overflowY: mainStyle.overflowY,
      headerFixed: Math.abs(beforeHeader - afterHeader) <= 1,
      footerFixed: Math.abs(beforeFooter - afterFooter) <= 1,
      footerInViewport: beforeFooter <= window.innerHeight + 2,
      didMainScroll,
    };
  });

  expect(res.ok, `Fixed shell check failed on ${routeLabel}: ${JSON.stringify(res)}`).toBe(true);
  if (res.ok) {
    expect(res.overflowY, `Main must scroll independently on ${routeLabel}`).toBe("auto");
    expect(res.headerFixed, `Header moved when main scrolled on ${routeLabel}`).toBe(true);
    expect(res.footerFixed, `Footer moved when main scrolled on ${routeLabel}`).toBe(true);
    expect(res.footerInViewport, `Footer not pinned to viewport bottom on ${routeLabel}`).toBe(true);
    expect(res.didMainScroll, `Main did not scroll on ${routeLabel}`).toBe(true);
  }
}

test.describe("UI Redesign — Fixed Shell, Responsive Layout & Zero Overflow Verification", () => {
  test("verifies fixed header/sidebar/footer, sidebar collapse, mobile drawer, and zero horizontal overflow across all roles", async ({
    browser,
  }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await context.newPage();

    // 1. Login Page (Desktop + Mobile)
    await page.goto("/login");
    await expect(page.getByText("Tri - Edu").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: /sign in to your workspace/i })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/login (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-login-desktop.png") });

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "/login (mobile)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-login-mobile.png") });
    await page.setViewportSize({ width: 1366, height: 860 });

    // 2. Platform Super Admin Dashboard + Sidebar Collapse + Data Tables
    await page.fill("#email", "platform.ops@demo.edtech.local");
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/platform");
    await expect(page.getByRole("heading", { name: /platform operations overview/i })).toBeVisible();
    await assertFixedShellAndScrollableMain(page, "/platform");
    await assertNoHorizontalOverflow(page, "/platform (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-platform-desktop.png") });

    // Test Desktop Sidebar Collapse / Expand Toggle
    const aside = page.locator("aside").first();
    const expandedWidth = await aside.evaluate((el) => el.getBoundingClientRect().width);
    expect(expandedWidth).toBeGreaterThanOrEqual(250);
    await page.getByRole("button", { name: /collapse sidebar/i }).click();
    await page.waitForTimeout(250);
    const collapsedWidth = await aside.evaluate((el) => el.getBoundingClientRect().width);
    expect(collapsedWidth).toBeLessThanOrEqual(80);
    await page.getByRole("button", { name: /expand sidebar/i }).click();
    await page.waitForTimeout(250);

    for (const route of ["/platform/institutes", "/platform/plans", "/platform/audit"]) {
      await page.goto(route);
      await page.waitForTimeout(300);
      await assertFixedShellAndScrollableMain(page, route);
      await page.setViewportSize({ width: 390, height: 844 });
      await assertNoHorizontalOverflow(page, `${route} (mobile)`);
      await page.setViewportSize({ width: 1366, height: 860 });
    }

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 3. Institute Owner — ERP Overview, Tables, Timetable, Fees, Reports, Learning & Mobile Drawer
    await page.fill("#email", "owner.a@demo.edtech.local");
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/institute");
    await expect(page.getByText(/coaching erp operations/i)).toBeVisible();
    await assertFixedShellAndScrollableMain(page, "/institute");
    await assertNoHorizontalOverflow(page, "/institute (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-institute-desktop.png") });

    // Check Mobile Drawer Open & Close on 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "/institute (mobile)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-institute-mobile.png") });
    await page.getByRole("button", { name: /open navigation menu/i }).click();
    await expect(page.getByRole("dialog", { name: /navigation menu/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-institute-mobile-drawer.png") });
    await page.getByRole("button", { name: /close navigation menu/i }).click();
    await expect(page.getByRole("dialog", { name: /navigation menu/i })).toHaveCount(0);

    // Check heavy table & grid routes on Tablet (768x1024) and Mobile (390x844)
    const heavyRoutes = [
      "/institute/students",
      "/institute/academics",
      "/institute/timetable",
      "/institute/attendance",
      "/institute/fees",
      "/institute/reports",
      "/institute/learning",
      "/institute/resources",
      "/institute/exams",
      "/institute/live-classes",
    ];
    for (const route of heavyRoutes) {
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.goto(route);
      await page.waitForTimeout(300);
      await assertFixedShellAndScrollableMain(page, `${route} (tablet)`);
      await assertNoHorizontalOverflow(page, `${route} (tablet)`);

      await page.setViewportSize({ width: 390, height: 844 });
      await assertNoHorizontalOverflow(page, `${route} (mobile)`);
    }

    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto("/institute/fees");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-institute-fees-desktop.png") });

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 4. Teacher Dashboard (Desktop + Mobile)
    await page.fill("#email", "teacher.a@demo.edtech.local");
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");
    await expect(page.getByRole("heading", { name: /assigned class sessions/i })).toBeVisible();
    await assertFixedShellAndScrollableMain(page, "/teacher");
    await assertNoHorizontalOverflow(page, "/teacher (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-teacher-desktop.png") });

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "/teacher (mobile)");
    await page.setViewportSize({ width: 1366, height: 860 });

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 5. Student Learning Portal + Results (Desktop + Mobile)
    await page.fill("#email", "student.a1@demo.edtech.local");
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/student/learn");
    await expect(page.getByRole("heading", { name: /examinations & chapter tests/i })).toBeVisible();
    await assertFixedShellAndScrollableMain(page, "/student/learn");
    await assertNoHorizontalOverflow(page, "/student/learn (desktop)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "09-student-learn-desktop.png") });

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "/student/learn (mobile)");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10-student-learn-mobile.png") });

    await page.goto("/student/results");
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page, "/student/results (mobile)");

    await context.close();
  });
});
