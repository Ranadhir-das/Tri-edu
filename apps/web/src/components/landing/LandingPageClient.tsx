"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FolderLock,
  GraduationCap,
  IndianRupee,
  Lock,
  Menu,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { useAuth, MePayload } from "@/lib/auth-context";
import { TriEduMark, TriEduTriadGraphic, TriEduWordmark } from "@/components/brand/TriEduLogo";

type TriadRoleKey = "all" | "teacher" | "student" | "parent";

const TRIAD_ROLE_DETAILS: Record<
  TriadRoleKey,
  {
    label: string;
    badge: string;
    accentText: string;
    accentBg: string;
    accentBorder: string;
    headline: string;
    summary: string;
    points: string[];
  }
> = {
  all: {
    label: "All Three",
    badge: "The Tri-Edu Model",
    accentText: "text-[#1B439B]",
    accentBg: "bg-[#EEF3FF]",
    accentBorder: "border-[#C7D7FE]",
    headline: "Teacher leads at the apex. Student & Parent stay aligned at the base.",
    summary:
      "Every batch schedule, QR attendance verification, study note, exam result, and fee receipt flows from one tenant-isolated system of record—without duplicate spreadsheets or scattered chat groups.",
    points: [
      "Server-enforced tenant, branch, and verified guardian isolation on every request",
      "Role-dedicated browser workspaces for Coaching Centers, Faculty, Students, and Super Admins",
      "Dedicated Android apps for Students and Parents with SHA-256 verified in-app updates",
    ],
  },
  teacher: {
    label: "Teacher",
    badge: "Top Apex · Mentor & Faculty",
    accentText: "text-[#1B439B]",
    accentBg: "bg-[#EEF3FF]",
    accentBorder: "border-[#C7D7FE]",
    headline: "Run live classrooms, verify attendance, and grade from one calm desk.",
    summary:
      "Teachers see only their assigned branches, courses, and batches—keeping daily academic delivery fast, focused, and distraction-free.",
    points: [
      "Host live interactive LiveKit sessions with camera, mic, screen share, raise-hand & chat",
      "Open unmarked registers, rotate zero-PII 90s QR tokens, and verify student attendance",
      "Upload virus-scanned PDFs, create versioned exams, and publish graded feedback",
    ],
  },
  student: {
    label: "Student",
    badge: "Base Left · Learner Experience",
    accentText: "text-[#1D4ED8]",
    accentBg: "bg-[#EFF6FF]",
    accentBorder: "border-[#BFDBFE]",
    headline: "Join live classes, read study PDFs offline, and take timed exams in-app.",
    summary:
      "Students get a focused web desk and native Android app with zero browser-redirect friction—everything opens cleanly right inside the app.",
    points: [
      "Join live interactive classrooms directly inside the Student app with one tap",
      "Open and download authorized PDF notes with an in-app study reader for offline revision",
      "Attempt timed exams with server-backed autosave and inspect published report cards",
    ],
  },
  parent: {
    label: "Parent",
    badge: "Base Right · Verified Guardian",
    accentText: "text-[#0F6B61]",
    accentBg: "bg-[#EAF7F4]",
    accentBorder: "border-[#B7E4D8]",
    headline: "Clear, verified visibility into attendance, marks, notices, and fees.",
    summary:
      "Parents install the dedicated Tri-Edu Parent app side-by-side and link to children strictly through institute verification—never guesswork or unverified claims.",
    points: [
      "Switch cleanly across multiple linked wards with read-only privacy boundaries",
      "Review real-time classroom attendance, homework completion, and published exam marks",
      "Track fee installment schedules, payment receipts, and institute notices in one place",
    ],
  },
};

const PLATFORM_MODULES = [
  {
    icon: UserCheck,
    title: "Admissions & Student CRM",
    description:
      "Track enquiries through counselling and conversion, assign branches, verify parent links, and run dry-run bulk CSV imports with row-level error reports.",
  },
  {
    icon: CalendarClock,
    title: "Academics, Batches & Timetable",
    description:
      "Configure academic years, courses, subjects, classrooms, and row-locked batch capacities with conflict-checked physical, online, and hybrid timetables.",
  },
  {
    icon: ClipboardCheck,
    title: "Verified Attendance & Rotating QR",
    description:
      "Separate teacher work logs and classroom registers. Rotating 90-second zero-PII QR tokens capture check-in evidence while teacher finalization stays mandatory.",
  },
  {
    icon: IndianRupee,
    title: "Transactional Fee Ledger",
    description:
      "Define course fee plans, installments, and approved concessions in exact INR decimal precision—with concurrency-safe receipts and approval-gated reversals.",
  },
  {
    icon: FolderLock,
    title: "Private Learning Library",
    description:
      "Store subject and chapter materials in private S3 buckets with ClamAV malware quarantine, version history, signed authorization, and offline student caching.",
  },
  {
    icon: FileCheck2,
    title: "Homework, Question Bank & Exams",
    description:
      "Author immutable question versions and exams with server-authoritative timers, idempotent autosave, objective auto-grading, manual review, and result revisions.",
  },
  {
    icon: Video,
    title: "Live Interactive Classrooms",
    description:
      "Self-hosted LiveKit WebRTC rooms authorized via short-lived backend tokens—supporting teacher host controls, screen sharing, raise hand, and moderated chat.",
  },
  {
    icon: FileSpreadsheet,
    title: "Notices, Reports & Audit Logs",
    description:
      "Deliver institute, branch, batch, or guardian notices through a transactional outbox, export formula-safe CSV reports, and audit every privileged change.",
  },
];

const WORKSPACES = [
  {
    title: "Coaching Center ERP",
    roles: "Owner · Institute Admin · Branch Manager · Coordinator · Accountant · Receptionist",
    variant: "navy" as const,
    accentBorder: "border-t-[#1B439B]",
    summary:
      "Multi-branch operational hub for admissions, student directory, batch transfers, timetable conflicts, staff attendance, manual fee collections, and analytics.",
  },
  {
    title: "Faculty / Teacher Desk",
    roles: "Teachers · Teaching Assistants",
    variant: "teal" as const,
    accentBorder: "border-t-[#0F6B61]",
    summary:
      "Scoped strictly to assigned subjects and batches—launch live rooms, finalize classroom registers, upload notes, grade homework, and assemble assessments.",
  },
  {
    title: "Student Web Desk",
    roles: "Enrolled Students",
    variant: "light" as const,
    accentBorder: "border-t-[#2563EB]",
    summary:
      "Browser companion to the Student Android app for joining live classes on larger screens, reading course materials, taking timed exams, and viewing marks.",
  },
  {
    title: "Platform Super Admin",
    roles: "SaaS Platform Operators",
    variant: "slate" as const,
    accentBorder: "border-t-[#181B20]",
    summary:
      "Onboard coaching institutes, assign manual SaaS plans and usage quotas, suspend delinquent tenants, and issue time-limited audited support grants.",
  },
];

const SECURITY_PILLARS = [
  {
    icon: Database,
    title: "PostgreSQL 18 Row-Level Security",
    body: "Defense-in-depth tenant isolation with FORCE ROW LEVEL SECURITY, a non-owner runtime database role, transaction-local tenant context, and composite tenant foreign keys.",
  },
  {
    icon: ShieldCheck,
    title: "Strict Server-Side RBAC & Guardian Links",
    body: "Every endpoint enforces active institute membership, branch boundaries, teacher batch assignments, and institute-verified student-guardian relationships.",
  },
  {
    icon: Lock,
    title: "Modern Session & Credential Hygiene",
    body: "HttpOnly cookies with CSRF protection on web, TOTP multi-factor authentication for privileged staff, and SecureStore rotating refresh tokens with reuse detection on mobile.",
  },
  {
    icon: Bell,
    title: "Private Scanned Files & Audit History",
    body: "Zero public buckets—every uploaded resource passes ClamAV scanning before download authorization, and sensitive financial or result amendments preserve full audit history.",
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
  const [activeRole, setActiveRole] = useState<TriadRoleKey>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const workspaceHref = me ? getWorkspacePath(me) : "/login";
  const currentRoleDetail = TRIAD_ROLE_DETAILS[activeRole];

  return (
    <div className="min-h-dvh w-full bg-[#F6F6F4] text-[#14171A]">
      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E6E5E0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1220px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="min-w-0 shrink-0" aria-label="Tri-Edu Home">
            <TriEduWordmark variant="navy" size="md" subtitle="Teacher · Student · Parent" />
          </Link>

          <nav className="hidden items-center gap-6 lg:flex" aria-label="Primary sections">
            <a href="#triad" className="text-[13.5px] font-medium text-[#525866] transition-colors hover:text-[#14171A]">
              The Triad
            </a>
            <a href="#modules" className="text-[13.5px] font-medium text-[#525866] transition-colors hover:text-[#14171A]">
              Modules
            </a>
            <a href="#workspaces" className="text-[13.5px] font-medium text-[#525866] transition-colors hover:text-[#14171A]">
              Workspaces
            </a>
            <a href="#apps" className="text-[13.5px] font-medium text-[#525866] transition-colors hover:text-[#14171A]">
              Mobile Apps
            </a>
            <a href="#security" className="text-[13.5px] font-medium text-[#525866] transition-colors hover:text-[#14171A]">
              Security
            </a>
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            <a
              href="#apps"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#D8D7D1] bg-white px-3.5 text-[13px] font-semibold text-[#14171A] transition-colors hover:border-[#1B439B] hover:text-[#1B439B]"
            >
              <Download className="h-3.5 w-3.5 text-[#1B439B]" />
              Android APKs
            </a>
            <Link
              href={workspaceHref}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1B439B] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#15357A]"
            >
              {me ? "Open Workspace" : "Sign In"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href={workspaceHref}
              className="hidden h-9 items-center gap-1.5 rounded-xl bg-[#1B439B] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#15357A] sm:inline-flex"
            >
              {me ? "Workspace" : "Sign In"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E5E0] bg-[#FBFAF8] text-[#14171A]"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Menu Panel */}
        {mobileMenuOpen ? (
          <div className="border-t border-[#E6E5E0] bg-white px-4 py-4 lg:hidden">
            <nav className="flex flex-col space-y-1" aria-label="Mobile sections">
              {[
                { href: "#triad", label: "The Triad" },
                { href: "#modules", label: "Platform Modules" },
                { href: "#workspaces", label: "Browser Workspaces" },
                { href: "#apps", label: "Mobile Apps (v1.1.0)" },
                { href: "#security", label: "Security & Multi-Tenancy" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#374151] hover:bg-[#F6F6F4] hover:text-[#14171A]"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#E6E5E0] pt-3 sm:grid-cols-2">
              <a
                href="#apps"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#D8D7D1] bg-white px-4 text-sm font-semibold text-[#14171A]"
              >
                <Download className="h-4 w-4 text-[#1B439B]" />
                Android APKs
              </a>
              <Link
                href={workspaceHref}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#1B439B] px-4 text-sm font-semibold text-white"
              >
                {me ? "Open Workspace" : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="w-full overflow-x-hidden">
        {/* HERO SECTION */}
        <section className="border-b border-[#E6E5E0] bg-white">
          <div className="mx-auto max-w-[1220px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Narrative Column */}
              <div className="min-w-0 lg:col-span-6">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#D5E1FC] bg-[#EEF3FF] px-3.5 py-1.5 text-xs font-semibold text-[#1B439B]">
                  <span className="h-2 w-2 rounded-full bg-[#0F6B61]" />
                  Multi-Tenant Coaching ERP · LMS · Live Classrooms
                </div>

                <h1 className="mt-5 font-editorial text-[32px] font-bold leading-[1.14] tracking-[-0.03em] text-[#14171A] sm:text-[40px] lg:text-[44px]">
                  One calm platform uniting{" "}
                  <span className="text-[#1B439B]">Teachers</span>,{" "}
                  <span className="text-[#2554B8]">Students</span>, and{" "}
                  <span className="text-[#0F6B61]">Parents</span>.
                </h1>

                <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-[#525866]">
                  <strong className="font-semibold text-[#14171A]">Tri-Edu</strong> brings multi-branch coaching
                  operations, live interactive classrooms, QR-verified attendance, manual INR fee ledgers, versioned
                  exams, and native Android apps into a single tenant-isolated platform.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href={workspaceHref}
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#1B439B] px-6 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(20,23,26,0.08)] transition-colors hover:bg-[#15357A]"
                  >
                    {me ? "Open Your Workspace" : "Sign In to Workspace"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a
                    href="#apps"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#D8D7D1] bg-[#FBFAF8] px-5 text-sm font-semibold text-[#14171A] transition-colors hover:border-[#1B439B] hover:bg-white hover:text-[#1B439B]"
                  >
                    <Smartphone className="h-4 w-4 text-[#0F6B61]" />
                    Download Student &amp; Parent Apps
                  </a>
                </div>

                {/* Honest Engineering Capability Strip */}
                <div className="mt-9 grid grid-cols-2 gap-3 border-t border-[#ECEBE6] pt-6 sm:grid-cols-4">
                  {[
                    { label: "Architecture", value: "Multi-Branch" },
                    { label: "Live Rooms", value: "LiveKit WebRTC" },
                    { label: "Tenant Isolation", value: "Postgres RLS" },
                    { label: "Mobile APKs", value: "v1.1.0 Live" },
                  ].map((item) => (
                    <div key={item.label} className="min-w-0">
                      <p className="text-xs font-medium text-[#717680]">{item.label}</p>
                      <p className="mt-0.5 font-mono text-[13px] font-semibold text-[#14171A]">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Interactive Triad Showcase Card */}
              <div className="min-w-0 lg:col-span-6">
                <div className="rounded-2xl border border-[#E6E5E0] bg-[#FBFAF8] p-5 shadow-[0_2px_12px_rgba(20,23,26,0.04)] sm:p-6">
                  {/* Role Switcher Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#717680]">
                      Explore the Triad
                    </span>
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Tri-Edu roles">
                      {(["all", "teacher", "student", "parent"] as const).map((key) => {
                        const selected = activeRole === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => setActiveRole(key)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                              selected
                                ? key === "parent"
                                  ? "bg-[#0F6B61] text-white"
                                  : "bg-[#1B439B] text-white"
                                : "border border-[#E6E5E0] bg-white text-[#525866] hover:border-[#D4D3CC] hover:text-[#14171A]"
                            }`}
                          >
                            {TRIAD_ROLE_DETAILS[key].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Triad Visual Diagram + Active Role Description */}
                  <div className="mt-4 grid grid-cols-1 items-center gap-5 sm:grid-cols-12">
                    <div className="flex justify-center sm:col-span-5">
                      <TriEduTriadGraphic activeNode={activeRole} className="h-auto w-full max-w-[250px]" />
                    </div>
                    <div className="min-w-0 sm:col-span-7">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${currentRoleDetail.accentBg} ${currentRoleDetail.accentBorder} ${currentRoleDetail.accentText}`}
                      >
                        {currentRoleDetail.badge}
                      </span>
                      <h2 className="mt-3 font-editorial text-[17px] font-bold leading-snug text-[#14171A]">
                        {currentRoleDetail.headline}
                      </h2>
                      <p className="mt-2 text-[13px] leading-relaxed text-[#525866]">
                        {currentRoleDetail.summary}
                      </p>
                      <ul className="mt-3.5 space-y-2">
                        {currentRoleDetail.points.map((pt) => (
                          <li key={pt} className="flex items-start gap-2 text-[12.5px] leading-snug text-[#374151]">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 1 — THE MEANING BEHIND TRI-EDU */}
        <section id="triad" className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B61]">
                Why It Is Named Tri-Edu
              </p>
              <h2 className="mt-2 font-editorial text-[26px] font-bold tracking-[-0.025em] text-[#14171A] sm:text-[30px]">
                Built around the three people who make learning work
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#525866]">
                Our geometric crest places the <strong className="text-[#14171A]">Teacher</strong> at the guiding
                apex above the <strong className="text-[#14171A]">Student</strong> and{" "}
                <strong className="text-[#14171A]">Parent</strong>, linked around an open book of shared academic
                progress.
              </p>
            </div>
            <div className="flex items-center gap-3 self-start rounded-2xl border border-[#E6E5E0] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(20,23,26,0.03)] md:self-auto">
              <TriEduMark size={44} variant="navy" decorative={false} />
              <div className="leading-snug">
                <p className="text-[13px] font-bold text-[#14171A]">The Tri-Edu Crest</p>
                <p className="text-xs text-[#717680]">Top: Teacher · Base: Student &amp; Parent</p>
              </div>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                role: "Top Apex · Teachers & Coaching Staff",
                title: "Teach, schedule, and administer without spreadsheet chaos",
                accent: "bg-[#1B439B]",
                pillBg: "bg-[#EEF3FF] text-[#1B439B]",
                icon: Users,
                items: [
                  "Dedicated Faculty Desk scoped strictly to assigned batches & subjects",
                  "One-click LiveKit classroom hosting with attendance & participation tracking",
                  "Rotating 90s QR check-in verification, assignment grading, and exam authoring",
                ],
              },
              {
                role: "Foundation Left · Students",
                title: "Study cleanly across live classrooms, notes, and assessments",
                accent: "bg-[#2554B8]",
                pillBg: "bg-[#EFF6FF] text-[#1D4ED8]",
                icon: GraduationCap,
                items: [
                  "In-app live classrooms & built-in PDF study reader—never bounced to a browser",
                  "Offline downloads for authorized PDF notes and chapter worksheets",
                  "Timed exams with server-backed autosave, reconnection recovery & report cards",
                ],
              },
              {
                role: "Foundation Right · Parents & Guardians",
                title: "Verified, calm visibility into every child's academic & fee record",
                accent: "bg-[#0F6B61]",
                pillBg: "bg-[#EAF7F4] text-[#0F6B61]",
                icon: ShieldCheck,
                items: [
                  "Institute-verified guardian links—unverified or revoked links grant zero access",
                  "Separate Tri-Edu Parent Android app with multi-child ward switching",
                  "Read-only attendance logs, published marks, homework status, receipts & notices",
                ],
              },
            ].map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.role}
                  className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]"
                >
                  <div className={`h-1.5 w-full ${pillar.accent}`} />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex items-center justify-between gap-3">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${pillar.pillBg}`}>
                        {pillar.role}
                      </span>
                      <Icon className="h-5 w-5 shrink-0 text-[#717680]" />
                    </div>
                    <h3 className="mt-4 font-editorial text-[18px] font-bold leading-snug text-[#14171A]">
                      {pillar.title}
                    </h3>
                    <ul className="mt-4 space-y-2.5 text-[13.5px] leading-relaxed text-[#525866]">
                      {pillar.items.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* SECTION 2 — ALL 8 COMPLETE PLATFORM MODULES */}
        <section id="modules" className="border-y border-[#E6E5E0] bg-white">
          <div className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1B439B]">
                End-to-End Platform Capabilities
              </p>
              <h2 className="mt-2 font-editorial text-[26px] font-bold tracking-[-0.025em] text-[#14171A] sm:text-[30px]">
                Every operational and academic workflow built in
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#525866]">
                Tri-Edu is engineered as a modular Django 5.2 + PostgreSQL 18 + Next.js + React Native system where
                admissions, academics, finances, learning resources, and live classes share one consistent database.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PLATFORM_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.title}
                    className="flex min-w-0 flex-col rounded-2xl border border-[#E6E5E0] bg-[#FBFAF8] p-5 transition-colors hover:border-[#D4D3CC] hover:bg-white"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E5E0] bg-white text-[#1B439B]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-editorial text-[15.5px] font-bold text-[#14171A]">{mod.title}</h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-[#525866]">{mod.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 3 — ROLE-DEDICATED BROWSER WORKSPACES */}
        <section id="workspaces" className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B61]">
                Role-Aware Web Panels
              </p>
              <h2 className="mt-2 font-editorial text-[26px] font-bold tracking-[-0.025em] text-[#14171A] sm:text-[30px]">
                Four focused browser workspaces—zero clutter
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#525866]">
                A single login identity can hold memberships across multiple institutes and switch cleanly between
                authorized workspaces while backend permissions enforce every route.
              </p>
            </div>
            <Link
              href={workspaceHref}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start rounded-xl border border-[#D8D7D1] bg-white px-4 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#1B439B] hover:text-[#1B439B] sm:self-auto"
            >
              {me ? "Go to Workspace" : "Open Login Portal"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {WORKSPACES.map((ws) => (
              <div
                key={ws.title}
                className={`flex min-w-0 flex-col rounded-2xl border border-[#E6E5E0] border-t-[3px] ${ws.accentBorder} bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]`}
              >
                <div className="flex items-center gap-3">
                  <TriEduMark size={34} variant={ws.variant} className="shrink-0" />
                  <h3 className="font-editorial text-[16px] font-bold text-[#14171A]">{ws.title}</h3>
                </div>
                <p className="mt-3 text-xs font-semibold text-[#1B439B]">{ws.roles}</p>
                <p className="mt-2.5 text-[13px] leading-relaxed text-[#525866]">{ws.summary}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 4 — NATIVE ANDROID APPS (STUDENT & PARENT v1.1.0) */}
        <section id="apps" className="border-y border-[#E6E5E0] bg-white">
          <div className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1B439B]">
                Installable Native Mobile Apps
              </p>
              <h2 className="mt-2 font-editorial text-[26px] font-bold tracking-[-0.025em] text-[#14171A] sm:text-[30px]">
                Separate Android apps for Students and Parents
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#525866]">
                Designed to install cleanly side-by-side on the same family device, with dedicated permissions, warm
                readable typography, and a built-in SHA-256 verified in-app updater for seamless future releases.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Student App Card */}
              <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#D5E1FC] bg-[#FBFAF8] p-6 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <TriEduMark size={44} variant="navy" />
                      <div>
                        <h3 className="font-editorial text-[19px] font-bold text-[#14171A]">Tri-Edu Student App</h3>
                        <p className="font-mono text-xs text-[#525866]">com.triedu.student · v1.1.0 · 45.7 MB</p>
                      </div>
                    </div>
                    <span className="rounded-full border border-[#C7D7FE] bg-[#EEF3FF] px-3 py-1 text-xs font-semibold text-[#1B439B]">
                      Android APK
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-[13.5px] text-[#374151]">
                    <li className="flex items-start gap-2.5">
                      <Video className="mt-0.5 h-4 w-4 shrink-0 text-[#1B439B]" />
                      <span>One-tap in-app LiveKit classrooms (audio, video, screen share, raise hand &amp; chat)</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#1B439B]" />
                      <span>In-app PDF study reader with offline caching for authorized course materials</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1B439B]" />
                      <span>Homework submissions, timed exams with autosave, attendance &amp; published results</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#1B439B]" />
                      <span>Built-in SHA-256 verified in-app update downloader and installer</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E5E0] pt-5">
                  <a
                    href="/downloads/tri-edu-student-v1.1.0.apk"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1B439B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
                  >
                    <Download className="h-4 w-4" />
                    Download Student APK (v1.1.0)
                  </a>
                  <span className="text-xs text-[#717680]">Android 8.0+ · Signed release build</span>
                </div>
              </div>

              {/* Parent App Card */}
              <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#C5E8DF] bg-[#FBFAF8] p-6 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <TriEduMark size={44} variant="teal" />
                      <div>
                        <h3 className="font-editorial text-[19px] font-bold text-[#14171A]">Tri-Edu Parent App</h3>
                        <p className="font-mono text-xs text-[#525866]">com.triedu.parent · v1.1.0 · 45.8 MB</p>
                      </div>
                    </div>
                    <span className="rounded-full border border-[#B7E4D8] bg-[#EAF7F4] px-3 py-1 text-xs font-semibold text-[#0F6B61]">
                      Android APK
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-[13.5px] text-[#374151]">
                    <li className="flex items-start gap-2.5">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                      <span>Zero camera or microphone permissions—privacy-focused read-only guardian design</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                      <span>Synced ward switcher for families with multiple verified children across branches</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                      <span>Interactive attendance history, exam schedules, published marks, notices &amp; fee receipts</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#0F6B61]" />
                      <span>Installs side-by-side with the Student app + built-in SHA-256 in-app updater</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E5E0] pt-5">
                  <a
                    href="/downloads/tri-edu-parent-v1.1.0.apk"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0F6B61] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B534B]"
                  >
                    <Download className="h-4 w-4" />
                    Download Parent APK (v1.1.0)
                  </a>
                  <span className="text-xs text-[#717680]">Android 8.0+ · Side-by-side install</span>
                </div>
              </div>
            </div>

            <p className="mt-5 text-xs leading-relaxed text-[#717680]">
              Note: Android APKs are signed release builds ready for direct installation. Future updates notify you
              inside the app automatically. The shared React Native codebase also maintains iOS native compatibility for
              Apple distribution.
            </p>
          </div>
        </section>

        {/* SECTION 5 — SECURITY & MULTI-TENANT FOUNDATION */}
        <section id="security" className="bg-[#14171A] text-white">
          <div className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5EEAD4]">
                Security &amp; Multi-Tenant Engineering
              </p>
              <h2 className="mt-2 font-editorial text-[26px] font-bold tracking-[-0.025em] text-white sm:text-[30px]">
                Tenant isolation enforced from the database up
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#B4BAC4]">
                Coaching institutes trust Tri-Edu with student records, attendance registers, exams, and fee ledgers.
                Authorization is verified server-side on every call—never trusted from client inputs.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {SECURITY_PILLARS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <div
                    key={sec.title}
                    className="min-w-0 rounded-2xl border border-[#262B33] bg-[#1B1F25] p-6"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#252B34] text-[#5EEAD4]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-editorial text-[16.5px] font-bold text-white">{sec.title}</h3>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-[#B4BAC4]">{sec.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 6 — CLOSING CTA */}
        <section className="mx-auto max-w-[1220px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-[#E6E5E0] bg-white p-7 shadow-[0_2px_10px_rgba(20,23,26,0.03)] sm:p-9 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <TriEduMark size={48} variant="navy" className="hidden shrink-0 sm:block" />
              <div>
                <h2 className="font-editorial text-[22px] font-bold tracking-[-0.025em] text-[#14171A] sm:text-[26px]">
                  Ready to open your Tri-Edu workspace?
                </h2>
                <p className="mt-1.5 max-w-xl text-[14px] leading-relaxed text-[#525866]">
                  Sign in with your institute credentials to open the Coaching ERP, Faculty Desk, Student Web Desk, or
                  Platform Admin console.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={workspaceHref}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1B439B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                {me ? "Open Workspace" : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/reset-password"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[#D8D7D1] bg-[#FBFAF8] px-4 text-sm font-semibold text-[#374151] transition-colors hover:border-[#1B439B] hover:bg-white hover:text-[#1B439B]"
              >
                Reset Password
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* STRUCTURED COMMERCIAL FOOTER */}
      <footer className="border-t border-[#E6E5E0] bg-white">
        <div className="mx-auto max-w-[1220px] px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 sm:col-span-2">
              <TriEduWordmark variant="navy" size="md" subtitle="Coaching ERP · LMS · Live Classrooms" />
              <p className="mt-3 max-w-md text-[13px] leading-relaxed text-[#525866]">
                Tri-Edu connects Teachers, Students, and Parents on a single multi-tenant platform engineered for
                reliability, tenant isolation, and calm everyday academic workflows.
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#717680]">Platform</p>
              <ul className="mt-3 space-y-2 text-[13px] text-[#525866]">
                <li>
                  <a href="#triad" className="hover:text-[#14171A]">
                    The Tri-Edu Triad
                  </a>
                </li>
                <li>
                  <a href="#modules" className="hover:text-[#14171A]">
                    Core Modules
                  </a>
                </li>
                <li>
                  <a href="#workspaces" className="hover:text-[#14171A]">
                    Browser Workspaces
                  </a>
                </li>
                <li>
                  <a href="#security" className="hover:text-[#14171A]">
                    Security &amp; RLS
                  </a>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#717680]">Access &amp; Apps</p>
              <ul className="mt-3 space-y-2 text-[13px] text-[#525866]">
                <li>
                  <Link href="/login" className="hover:text-[#14171A]">
                    Workspace Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/reset-password" className="hover:text-[#14171A]">
                    Password Recovery
                  </Link>
                </li>
                <li>
                  <a href="/downloads/tri-edu-student-v1.1.0.apk" className="hover:text-[#1B439B]">
                    Student Android APK (v1.1.0)
                  </a>
                </li>
                <li>
                  <a href="/downloads/tri-edu-parent-v1.1.0.apk" className="hover:text-[#0F6B61]">
                    Parent Android APK (v1.1.0)
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEBE6] pt-6 text-xs text-[#717680]">
            <p className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5" />
              <span>Tri-Edu Multi-Tenant Coaching Platform</span>
            </p>
            <p>Teacher · Student · Parent — Built on Django, PostgreSQL RLS, Next.js, LiveKit &amp; React Native</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
