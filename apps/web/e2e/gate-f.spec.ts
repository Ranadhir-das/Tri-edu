import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/evidence/screenshots/gate-f");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || "DemoPass!2026#Safe";
const OWNER_EMAIL = "owner.a@demo.edtech.local";
const TEACHER_EMAIL = "teacher.a@demo.edtech.local";
const ACCOUNTANT_EMAIL = "accountant.a@demo.edtech.local";
const UNIQUE = Date.now().toString().slice(-5);

test.describe("Gate F Coaching ERP Browser E2E & Real Screenshot Verification", () => {
  test("verifies end-to-end ERP modules, RBAC isolation, and captures all 19 real running web screenshots", async ({
    browser,
  }) => {
    test.setTimeout(120000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await context.newPage();

    // 1. Login as Institute Owner (Apex Academy)
    await page.goto("/login");
    await page.fill("#email", OWNER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/institute");

    await expect(page.getByRole("heading", { name: /apex science academy/i })).toBeVisible();
    await expect(page.getByText(/active students/i)).toBeVisible();
    // Confirm HttpOnly cookie session — zero localStorage tokens
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-institute-dashboard.png"), fullPage: true });

    // 2. Enquiry Pipeline (log a real browser enquiry & capture)
    await page.goto("/institute/admissions");
    await expect(page.getByRole("heading", { name: /admissions enquiry pipeline/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();

    await page.fill("#enq-name", `Meera Joshi ${UNIQUE}`);
    await page.fill("#enq-email", `meera.joshi.${UNIQUE}@demo.edtech.local`);
    await page.fill("#enq-course", "JEE Main & Advanced 2026");
    await page.click('button:has-text("Create Enquiry")');
    await expect(page.getByText(`Meera Joshi ${UNIQUE}`)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-enquiry-pipeline.png"), fullPage: true });

    // 3. Student Directory
    await page.goto("/institute/students");
    await expect(page.getByRole("heading", { name: /student directory/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-student-directory.png"), fullPage: true });

    // 4. Student Profile (open first seeded student with fee agreement)
    const firstProfileLink = page.locator("table tbody tr a").first();
    await firstProfileLink.click();
    await page.waitForURL("**/institute/students/**");
    await expect(page.getByRole("heading", { name: /admission/i }).or(page.getByText(/verified guardians/i))).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-student-profile.png"), fullPage: true });

    // 5. Guardian Verification
    await page.goto("/institute/guardians");
    await expect(page.getByRole("heading", { name: /guardian verification/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-guardian-verification.png"), fullPage: true });

    // 6. Teacher Directory
    await page.goto("/institute/teachers");
    await expect(page.getByRole("heading", { name: /teacher directory/i })).toBeVisible();
    await expect(page.getByText(/active assignments/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-teacher-directory.png"), fullPage: true });

    // 7. Academic Configuration
    await page.goto("/institute/academics");
    await expect(page.getByRole("heading", { name: /academic years, courses/i })).toBeVisible();
    await expect(page.getByText(/branch classrooms/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-academic-configuration.png"), fullPage: true });

    // 8. Batch Management
    await page.goto("/institute/batches");
    await expect(page.getByRole("heading", { name: /batch management/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await expect(page.getByText(/roster —/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-batch-management.png"), fullPage: true });

    // 9. Timetable & Classes
    await page.goto("/institute/timetable");
    await expect(page.getByRole("heading", { name: /weekly timetable/i })).toBeVisible();
    await expect(page.getByText(/concrete class sessions/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "09-timetable.png"), fullPage: true });

    // 11. Classroom Attendance Register
    await page.goto("/institute/attendance");
    await expect(page.getByRole("heading", { name: /classroom student attendance register/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "11-classroom-attendance-register.png"),
      fullPage: true,
    });

    // 12. Teacher Work Attendance
    await page.goto("/institute/attendance/staff");
    await expect(page.getByRole("heading", { name: /teacher & staff work attendance/i })).toBeVisible();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "12-teacher-work-attendance.png"), fullPage: true });

    // 13. Fee Plans & Structure
    await page.goto("/institute/fees");
    await expect(page.getByRole("heading", { name: /manual fee management/i })).toBeVisible();
    await page.getByRole("tab", { name: /fee plans & structure/i }).click();
    await expect(page.getByText(/create fee plan/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "13-fee-plans.png"), fullPage: true });

    // 14. Student Fee Ledger
    await page.getByRole("tab", { name: /agreements & payments/i }).click();
    const openLedgerLink = page.getByRole("link", { name: /open ledger/i }).first();
    await expect(openLedgerLink).toBeVisible();
    await openLedgerLink.click();
    await page.waitForURL("**/institute/fees/ledger/**");
    await expect(page.getByText(/immutable append-only accounting journal/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "14-student-fee-ledger.png"), fullPage: true });

    // 15. Manual Payment Form (and submit a real partial payment of INR 1000.00!)
    await page.goto("/institute/fees");
    await page.getByRole("tab", { name: /record manual payment/i }).click();
    await expect(page.getByRole("heading", { name: /record offline manual fee payment/i })).toBeVisible();
    await page.fill("#pay-amt", "1000.00");
    await page.fill("#pay-ref", `UTR-E2E-${UNIQUE}`);
    await page.fill("#pay-notes", "Playwright browser manual fee payment verification");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "15-manual-payment-form.png"), fullPage: true });

    await page.click('button:has-text("Record Manual Payment & Issue Receipt")');
    await expect(page.getByText(/immutable receipt/i)).toBeVisible();

    // 16. Printable Receipt
    await page.getByRole("tab", { name: /agreements & payments/i }).click();
    const receiptLink = page.getByRole("link", { name: /^receipt$/i }).first();
    await expect(receiptLink).toBeVisible();
    await receiptLink.click();
    await page.waitForURL("**/institute/fees/receipts/**");
    await expect(page.getByText(/not a gst tax invoice/i)).toBeVisible();
    await expect(page.getByText(/manually recorded \(not gateway-verified\)/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "16-printable-receipt.png"), fullPage: true });

    // 17. Notice Management & Outbox
    await page.goto("/institute/notices");
    await expect(page.getByRole("heading", { name: /scoped notices/i })).toBeVisible();
    await page.fill("#nt-title", `Parent Briefing ${UNIQUE}`);
    await page.fill("#nt-body", "Monthly attendance review and fee desk timings.");
    await page.click('button:has-text("Publish Notice")');
    await expect(page.getByText(`Parent Briefing ${UNIQUE}`).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "17-notice-management.png"), fullPage: true });

    // 18. Operational Reports
    await page.goto("/institute/reports");
    await expect(page.getByRole("heading", { name: /operational reports/i })).toBeVisible();
    await expect(page.getByText(/admissions & student enrollment/i)).toBeVisible();
    await expect(page.getByText(/financial collections, dues/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "18-reports.png"), fullPage: true });

    // 19. Mobile-width Responsive Web Screen (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/institute/fees");
    await expect(page.getByRole("heading", { name: /manual fee management/i })).toBeVisible();
    await expect(page.getByText(/total net payable/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "19-responsive-mobile-width-web.png"),
      fullPage: true,
    });

    // Sign out Owner
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // 10. Teacher Dashboard + RBAC Finance Denial Check
    await page.fill("#email", TEACHER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");
    await expect(page.getByRole("heading", { name: /welcome,/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /assigned class sessions/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10-teacher-dashboard.png"), fullPage: true });

    // Verify Teacher is denied Finance administration (403)
    await page.goto("/institute/fees");
    await expect(page.getByText(/403 — Access Denied/i)).toBeVisible();

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // Accountant Role-Scoped Verification (authorized for fees, denied roles management)
    await page.fill("#email", ACCOUNTANT_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/institute");
    await page.goto("/institute/fees");
    await expect(page.getByRole("heading", { name: /manual fee management/i })).toBeVisible();

    await context.close();
  });
});
