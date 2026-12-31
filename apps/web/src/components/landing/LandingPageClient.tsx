"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, Menu, X } from "lucide-react";
import { useAuth, MePayload } from "@/lib/auth-context";
import { TriEduMark, TriEduWordmark } from "@/components/brand/TriEduLogo";

type PreviewTab = "erp" | "student" | "parent";

const CAPABILITY_ROWS = [
  {
    index: "01",
    title: "Admissions, Enquiries & Bulk Import",
    description:
      "Track prospective students from first enquiry through counselling and branch enrollment. Import existing rosters via CSV with dry-run validation, duplicate checks, and row-level error downloads before committing a single record.",
    tags: "Enquiry Pipeline · Branch Assignment · Dry-Run CSV",
  },
  {
    index: "02",
    title: "Courses, Batches & Conflict-Free Timetables",
    description:
      "Organize academic years, subjects, classrooms, and batch capacities under database row locks. Schedule physical, online, or hybrid sessions with server-side teacher, classroom, and batch overlap prevention—and transfer students without losing attendance or fee history.",
    tags: "Multi-Branch · Capacity Locks · Schedule Checks",
  },
  {
    index: "03",
    title: "Classroom & Staff Attendance with Rotating QR",
    description:
      "Keep teacher work attendance separate from student classroom registers. Registers open unmarked by default; rotating 90-second zero-PII QR tokens record check-in evidence while teacher verification and audited correction workflows stay mandatory.",
    tags: "90s Rotating QR · Teacher Verification · Correction Log",
  },
  {
    index: "04",
    title: "Manual INR Fee Ledger & Printable Receipts",
    description:
      "Configure course fee plans, installments, and approved concessions using exact decimal INR arithmetic. Record cash, manual UPI, bank transfer, or cheque payments with concurrency-safe receipt numbers and approval-gated reversals that preserve settled entries.",
    tags: "Decimal INR Ledger · Concessions · Audited Reversals",
  },
  {
    index: "05",
    title: "Private Study Library, Homework & Timed Exams",
    description:
      "Publish versioned notes and worksheets backed by private ClamAV-scanned storage. Assign batch homework with teacher grading queues, build immutable question-bank exams with server-authoritative timers and autosave, and publish results with full revision history.",
    tags: "ClamAV Scanned S3 · Immutable Exams · Autosave",
  },
  {
    index: "06",
    title: "Live Interactive Classrooms & Scoped Reports",
    description:
      "Launch self-hosted LiveKit classrooms authorized with short-lived server tokens—complete with host controls, screen sharing, raise hand, and moderated chat. Send targeted notices through a transactional outbox and export formula-safe CSV reports.",
    tags: "LiveKit WebRTC · Outbox Notices · Formula-Safe CSV",
  },
];

const WORKSPACE_MATRIX = [
  {
    eyebrow: "INSTITUTE OPERATIONS",
    title: "Coaching Center ERP",
    roles: "Owner · Institute Admin · Branch Manager · Coordinator · Accountant · Receptionist",
    description:
      "Run admissions, student profiles, guardian verification, batch capacities, timetables, manual fee collections, notices, and branch-scoped operational reports.",
  },
  {
    eyebrow: "DAILY TEACHING",
    title: "Faculty Desk",
    roles: "Teachers · Teaching Assistants",
    description:
      "Focused strictly on assigned courses and batches: start live classes, open attendance registers, upload scanned notes, grade submissions, and assemble question banks.",
  },
  {
    eyebrow: "DESKTOP LEARNING",
    title: "Student Web Desk",
    roles: "Enrolled Students",
    description:
      "Join live classes from a laptop, read private study notes, submit assignments, complete timed online assessments, and inspect published report cards.",
  },
  {
    eyebrow: "SAAS GOVERNANCE",
    title: "Platform Administration",
    roles: "Platform Super Admins",
    description:
      "Onboard new coaching institutes, manage manual SaaS plans and usage quotas, suspend delinquent tenants, and issue time-limited audited support grants.",
  },
];

const SECURITY_LEDGER = [
  {
    num: "01",
    title: "PostgreSQL Row-Level Security & Branch Scope",
    body: "Tenant isolation is enforced inside the database using FORCE ROW LEVEL SECURITY, a dedicated non-owner runtime role, transaction-local tenant context, and composite tenant foreign keys.",
  },
  {
    num: "02",
    title: "Institute-Verified Parent Relationships",
    body: "Guardians cannot claim students independently and students cannot self-approve links. Unverified, expired, or revoked relationships grant zero access to attendance, marks, or fees.",
  },
  {
    num: "03",
    title: "Private Scanned Files — Zero Public Buckets",
    body: "Every uploaded PDF or worksheet enters quarantine and passes ClamAV malware scanning before download grants are issued. Active membership and batch entitlement are rechecked on access.",
  },
  {
    num: "04",
    title: "Immutable Ledgers, Exam Snapshots & Audit History",
    body: "Settled payments use compensating reversals, published exams freeze immutable question versions, result amendments record prior scores, and privileged actions write immutable audit trails.",
  },
];

function getWorkspacePath(me: MePayload): string {
  if (me.user.is_platform_superadmin && !me.active_membership) {
    return "/platform";
  }
  if (me.active_membership) {
    const cat = me.active_membership.role_category;
    if (cat === "TEACHER" || cat === "TEACHING_ASSISTANT") return "/teacher";
    if (cat === "STUDENT") return "/student/learn";
    return "/institute";
  }
  return "/select-membership";
}

export function LandingPageClient() {
  const { me } = useAuth();
  const [previewTab, setPreviewTab] = useState<PreviewTab>("erp");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const workspaceHref = me ? getWorkspacePath(me) : "/login";

  return (
    <div className="min-h-dvh w-full bg-[#FAF9F6] text-[#111315]">
      {/* Clean Minimal Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-[#E4E0D8] bg-[#FAF9F6]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="min-w-0 shrink-0" aria-label="Tri-Edu Home">
            <TriEduWordmark variant="color" size="md" editorial />
          </Link>

          <nav className="hidden items-center gap-8 lg:flex" aria-label="Primary navigation">
            <a href="#triad" className="text-[14px] text-[#52504C] transition-colors hover:text-[#111315]">
              The Triad
            </a>
            <a href="#platform" className="text-[14px] text-[#52504C] transition-colors hover:text-[#111315]">
              Platform
            </a>
            <a href="#workspaces" className="text-[14px] text-[#52504C] transition-colors hover:text-[#111315]">
              Workspaces
            </a>
            <a href="#apps" className="text-[14px] text-[#52504C] transition-colors hover:text-[#111315]">
              Mobile Apps
            </a>
            <a href="#security" className="text-[14px] text-[#52504C] transition-colors hover:text-[#111315]">
              Security
            </a>
          </nav>

          <div className="hidden items-center gap-4 lg:flex">
            <a
              href="#apps"
              className="text-[13.5px] font-medium text-[#52504C] transition-colors hover:text-[#111315]"
            >
              Android APKs
            </a>
            <Link
              href={workspaceHref}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#111315] px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-[#26292E]"
            >
              {me ? "Open workspace" : "Sign in"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href={workspaceHref}
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-[#111315] px-3.5 text-xs font-medium text-white sm:inline-flex"
            >
              {me ? "Workspace" : "Sign in"}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDD8CE] bg-white text-[#111315]"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-[#E4E0D8] bg-[#FAF9F6] px-4 py-4 lg:hidden">
            <nav className="flex flex-col divide-y divide-[#ECE8E0]" aria-label="Mobile navigation">
              {[
                { href: "#triad", label: "The Triad" },
                { href: "#platform", label: "Platform Capabilities" },
                { href: "#workspaces", label: "Browser Workspaces" },
                { href: "#apps", label: "Android Apps (v1.1.0)" },
                { href: "#security", label: "Security & Privacy" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 text-sm font-medium text-[#373532]"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <a
                href="#apps"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#D4CFC4] bg-white px-4 text-sm font-medium text-[#111315]"
              >
                <Download className="h-4 w-4" />
                Download APKs
              </a>
              <Link
                href={workspaceHref}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#111315] px-4 text-sm font-medium text-white"
              >
                {me ? "Open workspace" : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="w-full overflow-x-hidden">
        {/* EDITORIAL HERO */}
        <section className="mx-auto max-w-[1180px] px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-20 lg:px-8 lg:pt-20">
          <div className="max-w-[780px]">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#78746D]">
              Coaching ERP · Learning Management · Live Classrooms
            </p>
            <h1 className="mt-4 font-serif-editorial text-[34px] font-medium leading-[1.09] tracking-[-0.025em] text-[#111315] sm:text-[48px] lg:text-[56px]">
              One system of record for your coaching institute —{" "}
              <em className="font-normal italic text-[#183B8C]">
                uniting teachers, students, and parents.
              </em>
            </h1>
            <p className="mt-5 max-w-[640px] text-[16px] leading-[1.65] text-[#52504C] sm:text-[17px]">
              Run admissions, multi-branch batches, QR-verified attendance, manual fee receipts, study notes, timed
              exams, and live classrooms from one structured workspace — paired with separate Android apps for students
              and parents.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                href={workspaceHref}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#111315] px-6 text-[14.5px] font-medium text-white transition-colors hover:bg-[#26292E]"
              >
                {me ? "Open your workspace" : "Sign in to workspace"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#apps"
                className="inline-flex h-12 items-center gap-2 rounded-lg border border-[#D4CFC4] bg-white px-5 text-[14.5px] font-medium text-[#111315] transition-colors hover:border-[#111315]"
              >
                <Download className="h-4 w-4 text-[#52504C]" />
                Get Android apps (v1.1.0)
              </a>
            </div>
          </div>

          {/* AUTHENTIC INTERACTIVE PRODUCT WORKSPACE PREVIEW */}
          <div className="mt-12 sm:mt-14">
            {/* Underlined Surface Switcher */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E0D8]"
              role="tablist"
              aria-label="Tri-Edu product surface previews"
            >
              <div className="flex items-center gap-5 overflow-x-auto sm:gap-7">
                {(
                  [
                    { id: "erp", label: "Coaching ERP" },
                    { id: "student", label: "Student App" },
                    { id: "parent", label: "Parent App" },
                  ] as const
                ).map((tab) => {
                  const active = previewTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPreviewTab(tab.id)}
                      className={`-mb-px shrink-0 whitespace-nowrap border-b-2 pb-3 text-[13.5px] font-semibold transition-colors ${
                        active
                          ? "border-[#111315] text-[#111315]"
                          : "border-transparent text-[#78746D] hover:text-[#111315]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden pb-3 font-mono text-xs text-[#78746D] md:inline">
                Illustrative coaching center layout
              </span>
            </div>

            {/* Clean Architectural Browser / App Frame */}
            <div className="mt-5 overflow-hidden rounded-xl border border-[#DFDBD2] bg-white shadow-[0_14px_40px_rgba(17,19,21,0.05)]">
              {previewTab === "erp" ? (
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Miniature Sidebar Chrome */}
                  <div className="hidden border-r border-[#ECE8E0] bg-[#FAF9F6] p-5 lg:col-span-3 lg:block">
                    <div className="flex items-center gap-2 pb-4 border-b border-[#ECE8E0]">
                      <TriEduMark size={24} variant="color" />
                      <span className="text-[13.5px] font-bold text-[#111315]">Tri-Edu</span>
                      <span className="ml-auto font-mono text-xs text-[#78746D]">ERP</span>
                    </div>
                    <div className="mt-4 space-y-1 text-[13px]">
                      {[
                        { name: "Overview", active: false },
                        { name: "Admissions & Enquiries", active: false },
                        { name: "Batches & Timetable", active: true },
                        { name: "QR Attendance Register", active: false },
                        { name: "Manual Fee Ledger", active: false },
                        { name: "Study Library & Exams", active: false },
                        { name: "Live Classrooms", active: false },
                      ].map((row) => (
                        <div
                          key={row.name}
                          className={`rounded-md px-2.5 py-2 ${
                            row.active ? "bg-[#EEF2FB] font-semibold text-[#183B8C]" : "text-[#52504C]"
                          }`}
                        >
                          {row.name}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Main Operational Preview */}
                  <div className="min-w-0 p-5 sm:p-7 lg:col-span-9">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE8E0] pb-4">
                      <div>
                        <p className="font-mono text-xs text-[#78746D]">MAIN CAMPUS · ACADEMIC YEAR 2026–27</p>
                        <h2 className="mt-1 font-editorial text-[19px] font-bold text-[#111315]">
                          Today&apos;s Scheduled Batches &amp; Registers
                        </h2>
                      </div>
                      <span className="rounded-md border border-[#E4E0D8] bg-[#FAF9F6] px-2.5 py-1 font-mono text-xs text-[#52504C]">
                        Conflict-checked timetable
                      </span>
                    </div>

                    <div className="mt-4 overflow-x-auto">
                      <table className="min-w-full divide-y divide-[#ECE8E0] text-left text-[13.5px]">
                        <thead className="text-xs text-[#78746D]">
                          <tr>
                            <th className="py-2.5 pr-4 font-medium">Batch</th>
                            <th className="py-2.5 pr-4 font-medium">Subject &amp; Faculty</th>
                            <th className="py-2.5 pr-4 font-medium">Format</th>
                            <th className="py-2.5 text-right font-medium">Attendance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F2EFE9]">
                          <tr>
                            <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#111315]">JEE-PHY-M1</td>
                            <td className="py-3 pr-4 text-[#111315]">
                              Electrostatics · <span className="text-[#52504C]">Prof. R. Verma</span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-[#183B8C]">Hybrid · LiveKit</td>
                            <td className="py-3 text-right font-mono text-xs text-[#125C52]">QR verified</td>
                          </tr>
                          <tr>
                            <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#111315]">NEET-BIO-E2</td>
                            <td className="py-3 pr-4 text-[#111315]">
                              Human Physiology · <span className="text-[#52504C]">Dr. M. Nair</span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-[#52504C]">Classroom · Room 204</td>
                            <td className="py-3 text-right font-mono text-xs text-[#111315]">Register open</td>
                          </tr>
                          <tr>
                            <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#111315]">FND-MTH-A1</td>
                            <td className="py-3 pr-4 text-[#111315]">
                              Quadratic Equations · <span className="text-[#52504C]">S. Kulkarni</span>
                            </td>
                            <td className="py-3 pr-4 text-xs text-[#183B8C]">Online · LiveKit</td>
                            <td className="py-3 text-right font-mono text-xs text-[#78746D]">Scheduled</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#ECE8E0] pt-4 sm:grid-cols-3">
                      <div className="min-w-0">
                        <p className="text-xs text-[#78746D]">Fee Ledger</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-[#111315]">
                          INR receipts &amp; approval-gated reversals
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#78746D]">Study Files</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-[#111315]">
                          Private S3 with ClamAV quarantine
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#78746D]">Guardian Scope</p>
                        <p className="mt-0.5 text-[13px] font-semibold text-[#111315]">
                          Institute-verified parent linking
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : previewTab === "student" ? (
                <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-8 lg:grid-cols-12">
                  {/* Sleek Minimal Student Device Mockup */}
                  <div className="mx-auto w-full max-w-[320px] rounded-2xl border border-[#DFDBD2] bg-[#FAF9F6] p-4 lg:col-span-5">
                    <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-3">
                      <div className="flex items-center gap-2">
                        <TriEduMark size={20} variant="color" />
                        <span className="text-xs font-bold text-[#111315]">Tri-Edu Student</span>
                      </div>
                      <span className="font-mono text-xs text-[#78746D]">v1.1.0</span>
                    </div>
                    <div className="mt-3.5 space-y-2.5">
                      <div className="rounded-lg border border-[#D5E1FC] bg-[#EEF2FB] p-3">
                        <p className="font-mono text-xs text-[#183B8C]">LIVE IN APP</p>
                        <p className="mt-0.5 text-[13.5px] font-semibold text-[#111315]">
                          Physics — Electrostatics Lecture
                        </p>
                        <p className="mt-1 text-xs text-[#52504C]">Opens directly inside LiveKit classroom</p>
                      </div>
                      <div className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                        <p className="font-mono text-xs text-[#C2592B]">STUDY PDF · OFFLINE READY</p>
                        <p className="mt-0.5 text-[13.5px] font-semibold text-[#111315]">
                          Chapter 04 — Formula &amp; Problem Sheet
                        </p>
                        <p className="mt-1 text-xs text-[#52504C]">Opens inside built-in PDF study reader</p>
                      </div>
                      <div className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                        <p className="font-mono text-xs text-[#52504C]">TIMED ASSESSMENT</p>
                        <p className="mt-0.5 text-[13.5px] font-semibold text-[#111315]">
                          Weekly Unit Test · Server Autosave
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 lg:col-span-7">
                    <p className="font-mono text-xs uppercase tracking-[0.1em] text-[#C2592B]">
                      ANDROID · COM.TRIEDU.STUDENT
                    </p>
                    <h2 className="mt-2 font-serif-editorial text-[26px] font-medium leading-snug text-[#111315] sm:text-[30px]">
                      Live classes and study notes open right inside the app.
                    </h2>
                    <p className="mt-3 text-[15px] leading-relaxed text-[#52504C]">
                      No browser redirects when joining a class or opening a chapter PDF. Students save authorized
                      study materials for offline revision, take server-timed assessments with automatic answer saving,
                      and receive built-in SHA-256 verified updates automatically.
                    </p>
                    <div className="mt-6">
                      <a
                        href="/downloads/tri-edu-student-v1.1.0.apk"
                        className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#183B8C] px-5 text-sm font-medium text-white transition-colors hover:bg-[#132E6E]"
                      >
                        <Download className="h-4 w-4" />
                        Download Student APK (45.7 MB)
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-8 lg:grid-cols-12">
                  {/* Sleek Minimal Parent Device Mockup */}
                  <div className="mx-auto w-full max-w-[320px] rounded-2xl border border-[#DFDBD2] bg-[#FAF9F6] p-4 lg:col-span-5">
                    <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-3">
                      <div className="flex items-center gap-2">
                        <TriEduMark size={20} variant="color" />
                        <span className="text-xs font-bold text-[#111315]">Tri-Edu Parent</span>
                      </div>
                      <span className="font-mono text-xs text-[#125C52]">Verified</span>
                    </div>
                    <div className="mt-3.5 space-y-2.5">
                      <div className="rounded-lg border border-[#C6E5DD] bg-[#EAF6F3] p-3">
                        <p className="font-mono text-xs text-[#125C52]">LINKED WARD</p>
                        <p className="mt-0.5 text-[13.5px] font-semibold text-[#111315]">
                          Aarav Sharma · Class 12 Science
                        </p>
                        <p className="mt-1 text-xs text-[#52504C]">Verified by institute · Read-only access</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                          <p className="text-xs text-[#78746D]">Attendance</p>
                          <p className="mt-1 text-sm font-semibold text-[#111315]">Session log</p>
                        </div>
                        <div className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                          <p className="text-xs text-[#78746D]">Results</p>
                          <p className="mt-1 text-sm font-semibold text-[#111315]">Published marks</p>
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#E4E0D8] bg-white p-3">
                        <p className="font-mono text-xs text-[#52504C]">FEES &amp; NOTICES</p>
                        <p className="mt-0.5 text-[13px] font-medium text-[#111315]">
                          Installment schedule, receipts &amp; circulars
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 lg:col-span-7">
                    <p className="font-mono text-xs uppercase tracking-[0.1em] text-[#125C52]">
                      ANDROID · COM.TRIEDU.PARENT
                    </p>
                    <h2 className="mt-2 font-serif-editorial text-[26px] font-medium leading-snug text-[#111315] sm:text-[30px]">
                      A quieter, separate app built purely for parents.
                    </h2>
                    <p className="mt-3 text-[15px] leading-relaxed text-[#52504C]">
                      Installs side-by-side next to the Student app with zero camera or microphone permissions. Parents
                      switch seamlessly between verified children to check attendance logs, upcoming exam schedules,
                      published report cards, institute notices, and fee receipts.
                    </p>
                    <div className="mt-6">
                      <a
                        href="/downloads/tri-edu-parent-v1.1.0.apk"
                        className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#125C52] px-5 text-sm font-medium text-white transition-colors hover:bg-[#0D463E]"
                      >
                        <Download className="h-4 w-4" />
                        Download Parent APK (45.8 MB)
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2 — THE MEANING OF TRI-EDU (SWISS ARCHITECTURAL HAIRLINE GRID) */}
        <section id="triad" className="border-t border-[#E4E0D8] bg-white">
          <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
              <div className="max-w-[640px]">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#78746D]">
                  Why It Is Called Tri-Edu
                </p>
                <h2 className="mt-3 font-serif-editorial text-[30px] font-medium leading-[1.15] text-[#111315] sm:text-[38px]">
                  Three roles locked into one balanced triangle.
                </h2>
                <p className="mt-3 text-[15.5px] leading-relaxed text-[#52504C]">
                  Our emblem reflects how real coaching works: the teacher guides from the apex while the student and
                  parent form the foundation below — each given an interface tailored to their exact job.
                </p>
              </div>

              {/* Clean Bare Architectural Emblem Showcase */}
              <div className="flex shrink-0 items-center gap-5 self-start border-l border-[#E4E0D8] pl-5 md:self-auto md:pl-7">
                <TriEduMark size={84} variant="color" decorative={false} className="shrink-0" />
                <div className="space-y-1.5 text-xs">
                  <p className="flex items-center gap-2 font-medium text-[#111315]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#183B8C]" />
                    Top Apex — Teacher
                  </p>
                  <p className="flex items-center gap-2 font-medium text-[#111315]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#C2592B]" />
                    Base Left — Student
                  </p>
                  <p className="flex items-center gap-2 font-medium text-[#111315]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#125C52]" />
                    Base Right — Parent
                  </p>
                </div>
              </div>
            </div>

            {/* 3 Hairline-Separated Columns (NO Floating Rounded Cards!) */}
            <div className="mt-12 grid grid-cols-1 divide-y divide-[#E4E0D8] border-t border-[#E4E0D8] md:grid-cols-3 md:divide-x md:divide-y-0">
              <div className="min-w-0 py-7 md:py-8 md:pr-8">
                <p className="font-mono text-xs font-semibold text-[#183B8C]">01 · TEACHER &amp; INSTITUTE</p>
                <h3 className="mt-3 font-editorial text-[19px] font-bold text-[#111315]">
                  Lead classes without chasing spreadsheets
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#52504C]">
                  Manage multi-branch timetables, verify QR attendance registers, host live interactive sessions,
                  publish scanned PDF notes, and grade exams from a focused browser desk scoped strictly to your
                  assigned batches.
                </p>
              </div>

              <div className="min-w-0 py-7 md:px-8 md:py-8">
                <p className="font-mono text-xs font-semibold text-[#C2592B]">02 · STUDENT</p>
                <h3 className="mt-3 font-editorial text-[19px] font-bold text-[#111315]">
                  Focus on learning — online or offline
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#52504C]">
                  Join live classes right inside the app, read downloaded PDF notes offline without external browser
                  detours, submit homework, attempt server-timed tests with autosave, and inspect published results.
                </p>
              </div>

              <div className="min-w-0 py-7 md:py-8 md:pl-8">
                <p className="font-mono text-xs font-semibold text-[#125C52]">03 · PARENT &amp; GUARDIAN</p>
                <h3 className="mt-3 font-editorial text-[19px] font-bold text-[#111315]">
                  Verified clarity on progress and fees
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#52504C]">
                  Stay updated through institute-verified ward links in a dedicated Parent Android app — reviewing
                  classroom attendance, upcoming tests, published marks, notices, and fee receipts in read-only calm.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3 — COMPLETE CAPABILITIES LEDGER (EDITORIAL SPLIT INDEX) */}
        <section id="platform" className="border-t border-[#E4E0D8] bg-[#FAF9F6]">
          <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-4">
                <div className="lg:sticky lg:top-24">
                  <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#78746D]">
                    Complete Platform Scope
                  </p>
                  <h2 className="mt-3 font-serif-editorial text-[30px] font-medium leading-[1.15] text-[#111315] sm:text-[36px]">
                    Built for everyday coaching operations.
                  </h2>
                  <p className="mt-3.5 text-[14.5px] leading-relaxed text-[#52504C]">
                    Admissions, academics, attendance, fee accounting, study resources, assessments, and live classes
                    share one transactional system of record — so branches never fall out of sync.
                  </p>
                </div>
              </div>

              <div className="min-w-0 divide-y divide-[#E4E0D8] border-t border-b border-[#E4E0D8] lg:col-span-8">
                {CAPABILITY_ROWS.map((row) => (
                  <div
                    key={row.index}
                    className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-12 sm:gap-6 sm:py-7"
                  >
                    <div className="min-w-0 sm:col-span-4">
                      <span className="font-mono text-xs text-[#78746D]">{row.index}</span>
                      <h3 className="mt-1 font-editorial text-[17px] font-bold leading-snug text-[#111315]">
                        {row.title}
                      </h3>
                    </div>
                    <div className="min-w-0 sm:col-span-8">
                      <p className="text-[14.5px] leading-relaxed text-[#52504C]">{row.description}</p>
                      <p className="mt-2.5 font-mono text-xs text-[#78746D]">{row.tags}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4 — ROLE-SPECIFIC BROWSER WORKSPACES (SINGLE ARCHITECTURAL 2×2 FRAME) */}
        <section id="workspaces" className="border-t border-[#E4E0D8] bg-white">
          <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-[620px]">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#78746D]">
                  Browser Workspaces
                </p>
                <h2 className="mt-3 font-serif-editorial text-[30px] font-medium leading-[1.15] text-[#111315] sm:text-[36px]">
                  Every role sees only what belongs to their work.
                </h2>
              </div>
              <Link
                href={workspaceHref}
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#183B8C] hover:underline"
              >
                {me ? "Open your workspace" : "Go to sign in"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 overflow-hidden rounded-xl border border-[#E4E0D8] bg-[#FAF9F6]">
              <div className="grid grid-cols-1 divide-y divide-[#E4E0D8] md:grid-cols-2 md:divide-y-0">
                {WORKSPACE_MATRIX.map((ws, idx) => (
                  <div
                    key={ws.title}
                    className={`min-w-0 bg-white p-6 sm:p-8 ${
                      idx >= 2 ? "md:border-t md:border-[#E4E0D8]" : ""
                    } ${idx % 2 === 1 ? "md:border-l md:border-[#E4E0D8]" : ""}`}
                  >
                    <p className="font-mono text-xs tracking-[0.08em] text-[#78746D]">{ws.eyebrow}</p>
                    <h3 className="mt-2 font-editorial text-[20px] font-bold text-[#111315]">{ws.title}</h3>
                    <p className="mt-1.5 text-xs font-medium text-[#183B8C]">{ws.roles}</p>
                    <p className="mt-3 text-[14.5px] leading-relaxed text-[#52504C]">{ws.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5 — NATIVE ANDROID APPS (WARM STONE BAND) */}
        <section id="apps" className="border-t border-[#E4E0D8] bg-[#F2EFE9]">
          <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-[660px]">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#78746D]">
                Native Android Releases · v1.1.0
              </p>
              <h2 className="mt-3 font-serif-editorial text-[30px] font-medium leading-[1.15] text-[#111315] sm:text-[36px]">
                Two dedicated Android apps — built to install side by side.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[#52504C]">
                Students and parents have completely different habits and privacy needs. Both signed APKs include a
                built-in SHA-256 verified in-app updater so future releases install seamlessly without re-visiting the
                website.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Student APK Panel */}
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFDBD2] bg-white p-6 sm:p-8">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE8E0] pb-4">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#C2592B]">STUDENT APP</p>
                      <h3 className="mt-1 font-editorial text-[22px] font-bold text-[#111315]">Tri-Edu Student</h3>
                    </div>
                    <span className="font-mono text-xs text-[#52504C]">v1.1.0 · 45.7 MB</span>
                  </div>
                  <p className="mt-4 text-[14.5px] leading-relaxed text-[#52504C]">
                    Join LiveKit interactive classes right inside the app, open and cache authorized PDF notes for
                    offline study, submit assignments, attempt server-timed exams, and view published report cards.
                  </p>
                  <p className="mt-4 font-mono text-xs text-[#78746D]">
                    Package: com.triedu.student · Android 8.0+ · Built-in SHA-256 updater
                  </p>
                </div>

                <div className="mt-6 border-t border-[#ECE8E0] pt-5">
                  <a
                    href="/downloads/tri-edu-student-v1.1.0.apk"
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#183B8C] px-5 text-sm font-medium text-white transition-colors hover:bg-[#132E6E] sm:w-auto"
                  >
                    <Download className="h-4 w-4" />
                    Download Student APK
                  </a>
                </div>
              </div>

              {/* Parent APK Panel */}
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFDBD2] bg-white p-6 sm:p-8">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE8E0] pb-4">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#125C52]">PARENT APP</p>
                      <h3 className="mt-1 font-editorial text-[22px] font-bold text-[#111315]">Tri-Edu Parent</h3>
                    </div>
                    <span className="font-mono text-xs text-[#52504C]">v1.1.0 · 45.8 MB</span>
                  </div>
                  <p className="mt-4 text-[14.5px] leading-relaxed text-[#52504C]">
                    Installs cleanly alongside the Student app with zero camera or microphone permissions. Switch
                    between verified wards to review classroom attendance, exam schedules, published marks, notices,
                    and fee receipts.
                  </p>
                  <p className="mt-4 font-mono text-xs text-[#78746D]">
                    Package: com.triedu.parent · Android 8.0+ · Built-in SHA-256 updater
                  </p>
                </div>

                <div className="mt-6 border-t border-[#ECE8E0] pt-5">
                  <a
                    href="/downloads/tri-edu-parent-v1.1.0.apk"
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#125C52] px-5 text-sm font-medium text-white transition-colors hover:bg-[#0D463E] sm:w-auto"
                  >
                    <Download className="h-4 w-4" />
                    Download Parent APK
                  </a>
                </div>
              </div>
            </div>

            <p className="mt-5 text-xs leading-relaxed text-[#6E6A63]">
              Direct signed Android release builds. The shared React Native codebase also maintains iOS native SDK
              compatibility for future Apple distribution.
            </p>
          </div>
        </section>

        {/* SECTION 6 — SECURITY & TENANT ISOLATION (CALM MATTE CHARCOAL LEDGER) */}
        <section id="security" className="bg-[#141619] text-[#F5F4F0]">
          <div className="mx-auto max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-5">
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#9E9B93]">
                  Security &amp; Multi-Tenancy
                </p>
                <h2 className="mt-3 font-serif-editorial text-[30px] font-medium leading-[1.15] text-white sm:text-[38px]">
                  Private by architecture, verified on every request.
                </h2>
                <p className="mt-4 text-[15px] leading-relaxed text-[#B5B2AA]">
                  Every coaching institute&apos;s student directory, attendance history, exam paper, and fee ledger is
                  strictly isolated at the application and database layers — never trusting client-supplied IDs.
                </p>
              </div>

              <div className="min-w-0 divide-y divide-white/12 border-t border-b border-white/12 lg:col-span-7">
                {SECURITY_LEDGER.map((item) => (
                  <div key={item.num} className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-12 sm:gap-5">
                    <div className="font-mono text-xs text-[#9E9B93] sm:col-span-2 sm:pt-1">{item.num}</div>
                    <div className="min-w-0 sm:col-span-10">
                      <h3 className="font-editorial text-[16.5px] font-semibold text-white">{item.title}</h3>
                      <p className="mt-1.5 text-[14px] leading-relaxed text-[#B5B2AA]">{item.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 7 — QUIET EDITORIAL CLOSING CTA */}
        <section className="border-b border-[#E4E0D8] bg-[#FAF9F6]">
          <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center lg:px-8">
            <div>
              <h2 className="font-serif-editorial text-[28px] font-medium text-[#111315] sm:text-[34px]">
                Ready to open your Tri-Edu workspace?
              </h2>
              <p className="mt-1.5 text-[15px] text-[#52504C]">
                Sign in with your institute account for Coaching ERP, Faculty Desk, Student Web Desk, or Platform Admin.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={workspaceHref}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#111315] px-5 text-sm font-medium text-white transition-colors hover:bg-[#26292E]"
              >
                {me ? "Open workspace" : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/reset-password"
                className="inline-flex h-11 items-center rounded-lg border border-[#D4CFC4] bg-white px-4 text-sm font-medium text-[#111315] transition-colors hover:border-[#111315]"
              >
                Reset password
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* MINIMAL STRUCTURED FOOTER */}
      <footer className="bg-white">
        <div className="mx-auto max-w-[1180px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 sm:col-span-2">
              <TriEduWordmark variant="color" size="md" editorial />
              <p className="mt-3 max-w-sm text-[13.5px] leading-relaxed text-[#52504C]">
                Multi-tenant coaching operations, learning management, and live interactive classrooms — built around
                teachers, students, and parents.
              </p>
            </div>

            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-[0.1em] text-[#78746D]">Overview</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[#52504C]">
                <li>
                  <a href="#triad" className="hover:text-[#111315]">
                    The Triad
                  </a>
                </li>
                <li>
                  <a href="#platform" className="hover:text-[#111315]">
                    Platform Modules
                  </a>
                </li>
                <li>
                  <a href="#workspaces" className="hover:text-[#111315]">
                    Browser Workspaces
                  </a>
                </li>
                <li>
                  <a href="#security" className="hover:text-[#111315]">
                    Security &amp; Privacy
                  </a>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-[0.1em] text-[#78746D]">Access &amp; Downloads</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[#52504C]">
                <li>
                  <Link href="/login" className="hover:text-[#111315]">
                    Workspace Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/reset-password" className="hover:text-[#111315]">
                    Password Recovery
                  </Link>
                </li>
                <li>
                  <a href="/downloads/tri-edu-student-v1.1.0.apk" className="hover:text-[#183B8C]">
                    Student Android APK (v1.1.0)
                  </a>
                </li>
                <li>
                  <a href="/downloads/tri-edu-parent-v1.1.0.apk" className="hover:text-[#125C52]">
                    Parent Android APK (v1.1.0)
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE8E0] pt-6 text-xs text-[#78746D]">
            <p>Tri-Edu · Multi-Tenant Coaching Platform</p>
            <p>Teacher · Student · Parent</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
