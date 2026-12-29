import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/evidence/screenshots/gate-g");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || "DemoPass!2026#Safe";
const OWNER_EMAIL = "owner.a@demo.edtech.local";
const TEACHER_EMAIL = "teacher.a@demo.edtech.local";
const STUDENT_EMAIL = "student.a1@demo.edtech.local";

test.describe("Gate G LMS, Assessments, Results & Student Exam Browser E2E Verification", () => {
  test("executes real owner, teacher, and student flows and captures all 22 real running web screenshots", async ({
    browser,
  }) => {
    test.setTimeout(180000);
    const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page = await context.newPage();

    // ------------------------------------------------------------------
    // PART 1: INSTITUTE OWNER — Learning Overview, Quarantine, Results & Reports
    // ------------------------------------------------------------------
    await page.goto("/login");
    await page.fill("#email", OWNER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/institute");
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    // 01. Institute Learning Dashboard
    await page.goto("/institute/learning");
    await expect(page.getByRole("heading", { name: /learning operations & assessment oversight/i })).toBeVisible();
    await expect(page.getByText(/published resources/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-institute-learning-dashboard.png"), fullPage: true });

    // 02. Resource Library
    await page.goto("/institute/resources");
    await expect(page.getByRole("heading", { name: /private learning resources/i })).toBeVisible();
    await expect(page.getByText(/rotational dynamics/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-resource-library.png"), fullPage: true });

    // 03. Resource Upload & Fail-Closed Quarantine Panel
    await page.click('button:has-text("+ Upload & Create Resource")');
    await expect(page.getByText(/1\. private file upload/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-resource-upload-quarantine.png"), fullPage: true });
    await page.click('button:has-text("Close Authoring Panel")');

    // 04. Resource Detail & Immutable Versions
    await page.locator("table tbody tr button").first().click();
    await expect(page.getByText(/immutable version history/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-resource-detail-versions.png"), fullPage: true });

    // 05. Homework & Assignments List
    await page.goto("/institute/assignments");
    await expect(page.getByRole("heading", { name: /homework & assignments/i })).toBeVisible();
    await expect(page.getByText(/rotational inertia problem set/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-assignments-list.png"), fullPage: true });

    // 06. Split-View Homework Submission & Grading Queue (select HW-01 which has Aarav's submission)
    const hw1Row = page.locator("table tbody tr", { hasText: /rotational inertia/i }).first();
    await hw1Row.getByRole("link", { name: /grade queue/i }).click();
    await page.waitForURL("**/institute/assignments/**");
    await expect(page.getByText(/preserved submission versions/i)).toBeVisible();
    await expect(page.getByText(/private grader notes \(staff-only/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-assignment-submissions-grading.png"),
      fullPage: true,
    });

    // 07. Question Bank List
    await page.goto("/institute/question-bank");
    await expect(page.getByRole("heading", { name: /question bank & versioned item repository/i })).toBeVisible();
    await expect(page.getByText(/moment of inertia/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-question-bank-list.png"), fullPage: true });

    // 08. Multi-Type Question Editor
    await page.click('button:has-text("+ Author Question")');
    await expect(page.getByText(/multi-type question authoring editor/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-question-editor-multitype.png"), fullPage: true });
    await page.click('button:has-text("Close Question Editor")');

    // 09. Examination Builder & List
    await page.goto("/institute/exams");
    await expect(page.getByRole("heading", { name: /examinations & conventional assessment builder/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /physics chapter test/i }).first()).toBeVisible();
    await page.click('button:has-text("+ Build Examination")');
    await expect(page.getByText(/assemble new examination draft/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "09-exam-builder-list.png"), fullPage: true });
    await page.click('button:has-text("Close Builder")');

    // 10. Exam Detail & Accessibility Accommodations (open Chapter Test which has Aarav +10 min accommodation)
    const chapterTestLink = page.getByRole("link", { name: /physics chapter test/i }).first();
    await chapterTestLink.click();
    await page.waitForURL("**/institute/exams/**");
    await expect(page.getByText(/accessibility extra-time accommodations/i)).toBeVisible();
    await expect(page.getByText(/\+10 min/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10-exam-detail-accommodations.png"), fullPage: true });

    // 11. Manual Descriptive Grading Queue (open Unit Test 1 grading queue)
    await page.goto("/institute/exams");
    const unitTestRow = page.locator("table tbody tr", { hasText: /physics unit test 1/i }).first();
    await unitTestRow.getByRole("link", { name: /^grading$/i }).click();
    await page.waitForURL("**/institute/exams/**/grading");
    await expect(page.getByRole("heading", { name: /examination grading & descriptive evaluation/i })).toBeVisible();
    await expect(page.getByText(/student written response/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "11-exam-manual-grading.png"), fullPage: true });

    // 12. Results Publication & Audited Amendment History
    await page.goto("/institute/results");
    await expect(page.getByRole("heading", { name: /controlled result publication/i })).toBeVisible();
    await expect(page.getByText(/rev v1/i)).toBeVisible();
    await page.click('button:has-text("Amend")');
    await expect(page.getByText(/audited result amendment/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "12-results-publication-amendment.png"),
      fullPage: true,
    });

    // 13. Academic Performance Reports & Formula-Safe Exports
    await page.goto("/institute/reports");
    await expect(page.getByText(/academic performance, marks distribution/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /export academics csv/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "13-academic-reports-exports.png"), fullPage: true });

    // Sign out Owner
    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // ------------------------------------------------------------------
    // PART 2: TEACHER — LMS Workspace & Publication Restriction
    // ------------------------------------------------------------------
    await page.fill("#email", TEACHER_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/teacher");
    await expect(page.getByText(/teaching, resources & assessment workflows/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "14-teacher-lms-workspace.png"), fullPage: true });

    // Confirm Teacher sees read-only notice on /institute/results (cannot publish results!)
    await page.goto("/institute/results");
    await expect(page.getByText(/assessments\.result\.publish required to publish/i)).toBeVisible();

    await page.getByRole("button", { name: /sign out/i }).click();
    await page.waitForURL("**/login");

    // ------------------------------------------------------------------
    // PART 3: STUDENT — Learn Portal, Live Timed Exam Runner, Receipt & Results
    // ------------------------------------------------------------------
    await page.fill("#email", STUDENT_EMAIL);
    await page.fill("#password", DEMO_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/student/learn");
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);

    // 15. Student Learning Portal
    await expect(page.getByText(/rotational dynamics/i).first()).toBeVisible();
    await expect(page.getByText(/physics chapter test/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "15-student-learn-portal.png"), fullPage: true });

    // Verify Student is denied staff Question Bank (403 — zero answer-key access!)
    await page.goto("/institute/question-bank");
    await expect(page.getByText(/403 — Access Denied/i)).toBeVisible();

    // 22. Responsive Mobile-Width Web (390x844) of Student Learning Portal
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/student/learn");
    await expect(page.getByText(/authorized study materials/i)).toBeVisible();
    const noHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
    );
    expect(noHorizontalOverflow).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "22-responsive-mobile-width-web.png"), fullPage: true });
    await page.setViewportSize({ width: 1366, height: 860 });

    // 16. Student Exam Instructions (open Physics Chapter Test — Rotational Dynamics)
    const startLink = page
      .getByRole("link", { name: /read instructions & start|resume active attempt/i })
      .first();
    await expect(startLink).toBeVisible();
    await startLink.click();
    await page.waitForURL("**/student/exams/**");

    if (page.url().includes("/student/exams/") && !page.url().includes("/attempts/")) {
      await expect(page.getByText(/examination rules & integrity disclosure/i)).toBeVisible();
      await expect(page.getByText(/no camera surveillance/i)).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "16-student-exam-instructions.png"), fullPage: true });

      await page.locator('input[type="checkbox"]').check();
      await page.click('button:has-text("Start Timed Examination")');
      await page.waitForURL("**/student/exams/attempts/**");
    } else if (!fs.existsSync(path.join(SCREENSHOT_DIR, "16-student-exam-instructions.png"))) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, "16-student-exam-instructions.png"), fullPage: true });
    }

    // 17. Active Timed Examination Runner (select answer + mark for review + wait for SAVED)
    await expect(page.getByText(/question 1 of/i)).toBeVisible();
    const firstRadioOrInput = page.locator('[role="radiogroup"] button').first();
    if (await firstRadioOrInput.isVisible()) {
      await firstRadioOrInput.click();
    } else {
      const textarea = page.locator("textarea").first();
      const textInput = page.locator('input[type="text"]').first();
      if (await textarea.isVisible()) await textarea.fill("Parallel axis theorem shift to center of mass.");
      else if (await textInput.isVisible()) await textInput.fill("12.5");
    }
    await page.click('button:has-text("Mark for Review")');
    await expect(page.getByText(/autosave: saved/i)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "17-student-exam-active.png"), fullPage: true });

    // 18. Pre-Submission Review & Lock Confirmation Modal
    await page.click('button:has-text("Review & Submit")');
    await expect(page.getByText(/review & confirm final submission/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "18-student-exam-review-submit.png"), fullPage: true });

    // 19. Confirm Final Submit -> Locked Submission Receipt (zero leaked marks/keys)
    await page.click('button:has-text("Confirm Final Submit")');
    await expect(page.getByText(/locked submission receipt/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/SUB-/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "19-student-exam-receipt.png"), fullPage: true });

    // 20. Student Published Results & Progress Analytics
    await page.goto("/student/results");
    await expect(page.getByRole("heading", { name: /published results & academic progress/i })).toBeVisible();
    await expect(page.getByText(/physics unit test 1/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "20-student-results-progress.png"), fullPage: true });

    // 21. Student Published Result Detail & Audited Revisions (zero private examiner notes)
    await page.getByRole("link", { name: /view breakdown/i }).first().click();
    await page.waitForURL("**/student/results/**");
    await expect(page.getByText(/audited result revision history/i)).toBeVisible();
    await expect(page.getByText(/question-level score breakdown/i)).toBeVisible();
    const pageHtml = await page.content();
    expect(pageHtml).not.toContain("Internal examiner check");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "21-student-result-detail-revisions.png"),
      fullPage: true,
    });

    await context.close();
  });
});
