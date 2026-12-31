"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  FolderLock,
  GraduationCap,
  IndianRupee,
  Lock,
  Menu,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import { useAuth, MePayload } from "@/lib/auth-context";
import { TriEduMark, TriEduWordmark } from "@/components/brand/TriEduLogo";
import { Reveal } from "@/components/ui/Reveal";

type RoleTabKey = "teacher" | "student" | "parent";

const ROLE_EXPERIENCES: Record<
  RoleTabKey,
  {
    tabLabel: string;
    eyebrow: string;
    colorPill: string;
    accentColor: string;
    image: string;
    imageAlt: string;
    imageTag: string;
    heading: string;
    description: string;
    highlights: string[];
    ctaLabel: string;
    ctaHref: string;
  }
> = {
  teacher: {
    tabLabel: "Teachers & Institutes",
    eyebrow: "TOP APEX · FACULTY & COACHING ERP",
    colorPill: "bg-blue-50 text-[#1D4ED8] border-blue-200/80",
    accentColor: "bg-[#2563EB]",
    image: "/images/hero-classroom.jpg",
    imageAlt: "Teacher guiding coaching students on a modern smartboard in a sunlit classroom",
    imageTag: "Coaching ERP · Faculty Desk · Live Host",
    heading: "Teach effortlessly while every branch stays synchronized.",
    description:
      "Run multi-branch admissions, conflict-checked timetables, rotating 90-second QR attendance verification, live LiveKit classrooms, and INR fee receipts from one fast browser workspace.",
    highlights: [
      "Role-scoped dashboards for Owners, Branch Managers, Coordinators, Accountants & Teachers",
      "Launch interactive LiveKit classes with screen sharing, raise hand & moderated chat",
      "Upload virus-scanned study notes, create versioned exams, and grade submissions quickly",
    ],
    ctaLabel: "Open workspace sign in",
    ctaHref: "/login",
  },
  student: {
    tabLabel: "Students",
    eyebrow: "BASE LEFT · STUDENT MOBILE & WEB",
    colorPill: "bg-orange-50 text-[#C2410C] border-orange-200/80",
    accentColor: "bg-[#F97316]",
    image: "/images/student-study.jpg",
    imageAlt: "Student wearing headphones attending a live class on the Tri-Edu Android app",
    imageTag: "Tri-Edu Student App · v1.1.0 Android",
    heading: "Live classes, offline notes, and timed tests — all inside one app.",
    description:
      "Zero browser redirects when joining a live lecture or opening a chapter PDF. Students download authorized notes for offline study and complete server-timed exams with automatic answer saving.",
    highlights: [
      "One-tap in-app LiveKit classrooms with audio, camera, raise hand, and class chat",
      "Built-in PDF study reader with offline downloads for authorized batch materials",
      "Server-authoritative timed assessments, autosave recovery & published report cards",
    ],
    ctaLabel: "Download Student APK (v1.1.0)",
    ctaHref: "/downloads/tri-edu-student-v1.1.0.apk",
  },
  parent: {
    tabLabel: "Parents & Guardians",
    eyebrow: "BASE RIGHT · VERIFIED PARENT APP",
    colorPill: "bg-teal-50 text-[#0F766E] border-teal-200/80",
    accentColor: "bg-[#0D9488]",
    image: "/images/parent-connect.jpg",
    imageAlt: "Parent and teenager reviewing verified academic progress together on a smartphone",
    imageTag: "Tri-Edu Parent App · Side-by-Side Install",
    heading: "Real-time clarity on attendance, exam marks, notices, and fees.",
    description:
      "A separate, privacy-focused Parent Android app with zero camera or microphone permissions — linked strictly through institute verification so families track every child in peace.",
    highlights: [
      "Installs cleanly side-by-side next to the Student app on the same phone",
      "Multi-ward switcher covering classroom attendance, upcoming tests & published results",
      "Transparent installment schedules, digital fee receipts & instant institute notices",
    ],
    ctaLabel: "Download Parent APK (v1.1.0)",
    ctaHref: "/downloads/tri-edu-parent-v1.1.0.apk",
  },
};

const WORKSPACE_SURFACES = [
  {
    name: "Coaching Center ERP",
    roles: "Owners · Admins · Branch Managers · Accountants · Receptionists",
    accent: "from-[#2563EB] to-[#4338CA]",
    detail: "Admissions CRM, multi-branch batches, conflict-free timetables, manual INR fee ledgers, notices & reports.",
  },
  {
    name: "Faculty Desk",
    roles: "Teachers · Teaching Assistants",
    accent: "from-[#0D9488] to-[#0891B2]",
    detail: "Assigned batches only: host live classrooms, finalize QR registers, publish PDFs, build exams & grade homework.",
  },
  {
    name: "Student Web Desk",
    roles: "Enrolled Students",
    accent: "from-[#F97316] to-[#EA580C]",
    detail: "Full laptop experience for live classes, chapter notes, assignment uploads, timed exams & marks breakdown.",
  },
  {
    name: "Platform Super Admin",
    roles: "SaaS Platform Operators",
    accent: "from-[#334155] to-[#0F172A]",
    detail: "Multi-institute onboarding, manual SaaS plans & quotas, tenant suspension & time-limited audited support grants.",
  },
];

const SECURITY_CARDS = [
  {
    icon: Database,
    title: "PostgreSQL 18 Row-Level Security",
    body: "Defense-in-depth multi-tenant isolation enforced with FORCE RLS, a dedicated non-owner runtime role, and composite tenant foreign keys.",
  },
  {
    icon: ShieldCheck,
    title: "Institute-Verified Parent Links",
    body: "Guardians cannot self-claim students and unverified or revoked links immediately lose online access to academic and financial records.",
  },
  {
    icon: FolderLock,
    title: "ClamAV-Scanned Private Storage",
    body: "Zero public buckets. Every uploaded note or attachment passes malware quarantine scanning before signed download authorization.",
  },
  {
    icon: Lock,
    title: "Audited Ledgers & Session Hygiene",
    body: "HttpOnly CSRF web cookies, TOTP MFA for privileged staff, SecureStore rotating mobile tokens, and immutable financial & exam revision trails.",
  },
];

function getWorkspacePath(me: MePayload): string {
  if (me.user.is_platform_superadmin && !me.active_membership) return "/platform";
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
  const [activeRole, setActiveRole] = useState<RoleTabKey>("teacher");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const workspaceHref = me ? getWorkspacePath(me) : "/login";
  const currentExp = ROLE_EXPERIENCES[activeRole];

  return (
    <div className="min-h-dvh w-full bg-white text-[#0F172A]">
      {/* Scroll-Aware Frosted Glass Navbar */}
      <header
        className={`sticky top-0 z-40 transition-all duration-300 ${
          scrolled
            ? "border-b border-slate-200/80 bg-white/85 shadow-[0_4px_24px_rgba(15,23,42,0.05)] backdrop-blur-xl"
            : "border-b border-transparent bg-white/80 backdrop-blur-md"
        }`}
      >
        <div className="mx-auto flex h-[68px] max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="min-w-0 shrink-0" aria-label="Tri-Edu Home">
            <TriEduWordmark variant="color" size="md" />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
            {[
              { href: "#triad", label: "The Triad" },
              { href: "#platform", label: "Features" },
              { href: "#workspaces", label: "Workspaces" },
              { href: "#apps", label: "Mobile Apps" },
              { href: "#security", label: "Security" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full px-3.5 py-2 text-[14px] font-medium text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-950"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            <a
              href="#apps"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-[13.5px] font-semibold text-slate-700 transition-all duration-200 hover:border-blue-300 hover:text-[#2563EB]"
            >
              <Download className="h-3.5 w-3.5" />
              Android APKs
            </a>
            <Link
              href={workspaceHref}
              className="group inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0F172A] px-5 text-[13.5px] font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1E293B] hover:shadow-md"
            >
              {me ? "Open Workspace" : "Sign In"}
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              href={workspaceHref}
              className="hidden h-9 items-center gap-1 rounded-full bg-[#0F172A] px-4 text-xs font-semibold text-white sm:inline-flex"
            >
              {me ? "Workspace" : "Sign In"}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-900 transition-colors hover:bg-slate-100"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Smooth Mobile Drawer */}
        <div
          className={`overflow-hidden border-t border-slate-200/80 bg-white transition-all duration-300 ease-out lg:hidden ${
            mobileMenuOpen ? "max-h-[420px] opacity-100" : "max-h-0 border-t-0 opacity-0"
          }`}
        >
          <div className="px-4 py-4">
            <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
              {[
                { href: "#triad", label: "The Triad" },
                { href: "#platform", label: "Platform Features" },
                { href: "#workspaces", label: "Role Workspaces" },
                { href: "#apps", label: "Android Apps (v1.1.0)" },
                { href: "#security", label: "Security & Privacy" },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <a
                href="#apps"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800"
              >
                <Download className="h-4 w-4 text-[#2563EB]" />
                Android APKs
              </a>
              <Link
                href={workspaceHref}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] px-4 text-sm font-semibold text-white"
              >
                {me ? "Open Workspace" : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" className="w-full overflow-x-hidden">
        {/* HERO SECTION — MODERN VISUAL SPLIT WITH AMBIENT DEPTH & FLOATING LIVE CARDS */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#F8FAFF] via-white to-white">
          {/* Subtle contemporary radial light accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-0 h-[420px] w-[420px] rounded-full bg-blue-100/60 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-[340px] w-[340px] rounded-full bg-teal-100/50 blur-3xl"
          />

          <div className="relative mx-auto max-w-[1240px] px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-20 lg:px-8 lg:pt-16 lg:pb-24">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
              {/* Left Modern Hero Copy */}
              <div className="min-w-0 lg:col-span-6">
                <div className="animate-te-fade-up inline-flex items-center gap-2 rounded-full border border-blue-200/70 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] shadow-xs backdrop-blur-sm">
                  <Sparkles className="h-3.5 w-3.5 text-[#0D9488]" />
                  Coaching ERP · LMS · Live Interactive Classrooms
                </div>

                <h1 className="animate-te-fade-up-d1 mt-5 font-editorial text-[34px] font-extrabold leading-[1.08] tracking-[-0.035em] text-[#0F172A] sm:text-[46px] lg:text-[54px]">
                  The modern platform uniting{" "}
                  <span className="bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#0D9488] bg-clip-text text-transparent">
                    teachers, students &amp; parents.
                  </span>
                </h1>

                <p className="animate-te-fade-up-d2 mt-5 max-w-xl text-[16px] leading-[1.65] text-slate-600 sm:text-[17px]">
                  Run multi-branch coaching operations, live LiveKit classrooms, rotating QR attendance, manual INR fee
                  ledgers, scanned study notes, and timed exams — paired with dedicated Android apps for students and
                  parents.
                </p>

                <div className="animate-te-fade-up-d2 mt-8 flex flex-wrap items-center gap-3.5">
                  <Link
                    href={workspaceHref}
                    className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-6 text-[14.5px] font-semibold text-white shadow-[0_10px_25px_rgba(37,99,235,0.28)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(37,99,235,0.36)]"
                  >
                    {me ? "Open Your Workspace" : "Sign In to Workspace"}
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </Link>
                  <a
                    href="#apps"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-5 text-[14.5px] font-semibold text-slate-800 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm"
                  >
                    <Smartphone className="h-4 w-4 text-[#0D9488]" />
                    Get Android Apps
                  </a>
                </div>

                {/* Clean Brand Triad Color Key */}
                <div className="animate-te-fade-up-d2 mt-9 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-slate-200/80 pt-6 text-xs font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
                    Teacher Apex
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F97316]" />
                    Student App
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0D9488]" />
                    Parent App
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-500">
                    v1.1.0 APKs Live
                  </span>
                </div>
              </div>

              {/* Right Visual Hero Photography Showcase + Floating Glass UI Cards */}
              <div className="animate-te-fade-up-d1 min-w-0 lg:col-span-6">
                <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.14)]">
                  <img
                    src="/images/hero-classroom.jpg"
                    alt="Teacher explaining concepts on an interactive smartboard to engaged coaching students"
                    width={1280}
                    height={720}
                    className="aspect-[16/11] w-full object-cover transition-transform duration-700 ease-out hover:scale-[1.03]"
                  />
                  {/* Subtle bottom scrim for glass card legibility */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent"
                  />

                  {/* Top-Left Floating Live Classroom Glass Pill */}
                  <div className="animate-te-float-slow absolute top-3.5 left-3.5 flex items-center gap-2.5 rounded-2xl border border-white/60 bg-white/90 px-3.5 py-2 shadow-lg backdrop-blur-md sm:top-4 sm:left-4">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    </span>
                    <div className="leading-tight">
                      <p className="text-xs font-bold text-slate-900">LiveKit HD Classroom</p>
                      <p className="text-xs text-slate-600">Web &amp; In-App Native Join</p>
                    </div>
                  </div>

                  {/* Bottom-Right Floating Verified Attendance Glass Card */}
                  <div className="animate-te-float-delayed absolute right-3.5 bottom-3.5 flex items-center gap-3 rounded-2xl border border-white/50 bg-white/92 px-3.5 py-2.5 shadow-lg backdrop-blur-md sm:right-4 sm:bottom-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                      <QrCode className="h-5 w-5" />
                    </div>
                    <div className="leading-tight">
                      <p className="text-xs font-bold text-slate-900">90s Rotating QR Verified</p>
                      <p className="text-xs text-slate-600">Synced instantly with Parents</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2 — INTERACTIVE PHOTO-LED TRIAD SWITCHER */}
        <section id="triad" className="border-t border-slate-100 bg-[#F8FAFC] py-16 sm:py-22">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2.5">
                    <TriEduMark size={28} variant="color" />
                    <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#2563EB]">
                      Why It Is Named Tri-Edu
                    </span>
                  </div>
                  <h2 className="mt-3 font-editorial text-[28px] font-extrabold tracking-[-0.03em] text-slate-950 sm:text-[38px]">
                    Designed around all three sides of learning.
                  </h2>
                  <p className="mt-2.5 text-[15.5px] leading-relaxed text-slate-600">
                    Switch between each corner of our Triad emblem to see how Tri-Edu adapts to teachers, students, and
                    parents without forcing everyone into one cluttered screen.
                  </p>
                </div>

                {/* Smooth Interactive Segmented Role Switcher */}
                <div
                  className="inline-flex w-full items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs sm:w-auto"
                  role="tablist"
                  aria-label="Explore Tri-Edu roles"
                >
                  {(["teacher", "student", "parent"] as const).map((key) => {
                    const selected = activeRole === key;
                    const activeClass =
                      key === "teacher"
                        ? "bg-[#2563EB] text-white shadow-sm"
                        : key === "student"
                          ? "bg-[#F97316] text-white shadow-sm"
                          : "bg-[#0D9488] text-white shadow-sm";
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActiveRole(key)}
                        className={`shrink-0 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-semibold transition-all duration-200 sm:text-[13px] ${
                          selected ? activeClass : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                        }`}
                      >
                        {ROLE_EXPERIENCES[key].tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Reveal>

            {/* Cross-Fading Interactive Experience Panel */}
            <div
              key={activeRole}
              className="animate-te-panel-in mt-9 grid grid-cols-1 items-center gap-8 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_12px_40px_rgba(15,23,42,0.05)] sm:p-8 lg:grid-cols-12 lg:gap-10"
            >
              {/* Photo Showcase Side */}
              <div className="min-w-0 lg:col-span-6">
                <div className="group relative overflow-hidden rounded-2xl bg-slate-100">
                  <img
                    src={currentExp.image}
                    alt={currentExp.imageAlt}
                    width={960}
                    height={720}
                    className="aspect-[4/3] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                  <div className="absolute bottom-3 left-3 rounded-xl border border-white/50 bg-slate-950/75 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md">
                    {currentExp.imageTag}
                  </div>
                </div>
              </div>

              {/* Narrative & Benefits Side */}
              <div className="min-w-0 lg:col-span-6">
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${currentExp.colorPill}`}
                >
                  <span className={`h-2 w-2 rounded-full ${currentExp.accentColor}`} />
                  {currentExp.eyebrow}
                </span>

                <h3 className="mt-4 font-editorial text-[24px] font-extrabold leading-snug tracking-[-0.025em] text-slate-950 sm:text-[30px]">
                  {currentExp.heading}
                </h3>

                <p className="mt-3 text-[15px] leading-relaxed text-slate-600">{currentExp.description}</p>

                <ul className="mt-6 space-y-3">
                  {currentExp.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-[13.5px] font-medium text-slate-700 transition-colors duration-200 hover:border-slate-200 hover:bg-slate-50"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9488]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-7">
                  {currentExp.ctaHref.startsWith("/downloads/") ? (
                    <a
                      href={currentExp.ctaHref}
                      className="group inline-flex h-11 items-center gap-2 rounded-full bg-[#0F172A] px-6 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1E293B] hover:shadow-md"
                    >
                      <Download className="h-4 w-4" />
                      {currentExp.ctaLabel}
                    </a>
                  ) : (
                    <Link
                      href={workspaceHref}
                      className="group inline-flex h-11 items-center gap-2 rounded-full bg-[#0F172A] px-6 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1E293B] hover:shadow-md"
                    >
                      {me ? "Open Your Workspace" : currentExp.ctaLabel}
                      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3 — MODERN ASYMMETRIC BENTO FEATURE SHOWCASE */}
        <section id="platform" className="bg-white py-16 sm:py-22">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#2563EB]">
                  Complete Coaching Suite
                </p>
                <h2 className="mt-2.5 font-editorial text-[28px] font-extrabold tracking-[-0.03em] text-slate-950 sm:text-[38px]">
                  Everything your institute runs — engineered together.
                </h2>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-slate-600">
                  Admissions, academics, attendance, manual fee accounting, private learning materials, exams, and live
                  classrooms all operate on one cohesive platform.
                </p>
              </div>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* Bento 1 (Wide 7 cols): Live Classrooms & Hybrid Timetables */}
              <Reveal className="min-w-0 md:col-span-7" delayMs={40}>
                <div className="group flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-gradient-to-br from-[#F8FAFF] to-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-blue-300/80 hover:shadow-[0_18px_40px_rgba(37,99,235,0.09)] sm:p-7">
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-sm">
                        <Video className="h-5 w-5" />
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        Self-Hosted LiveKit
                      </span>
                    </div>
                    <h3 className="mt-5 font-editorial text-[21px] font-bold text-slate-950">
                      Live Interactive Classrooms &amp; Conflict-Free Timetables
                    </h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
                      Schedule physical, online, or hybrid sessions with server-side teacher, room, and batch overlap
                      prevention. Launch HD LiveKit rooms with short-lived backend tokens, screen share, raise hand, and
                      moderated chat.
                    </p>
                  </div>

                  {/* Sleek Live Classroom Mini Stage */}
                  <div className="mt-6 rounded-2xl border border-slate-800 bg-[#0F172A] p-4 text-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                        Physics Batch A · Hybrid Session
                      </span>
                      <span className="font-mono text-slate-400">Token-Authorized Room</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-200">
                      <span className="rounded-lg bg-white/10 px-2.5 py-1.5">Host Controls</span>
                      <span className="rounded-lg bg-white/10 px-2.5 py-1.5">Screen Share</span>
                      <span className="rounded-lg bg-white/10 px-2.5 py-1.5">Raise Hand</span>
                      <span className="rounded-lg bg-white/10 px-2.5 py-1.5">In-App Mobile Join</span>
                    </div>
                  </div>
                </div>
              </Reveal>

              {/* Bento 2 (5 cols): QR Attendance */}
              <Reveal className="min-w-0 md:col-span-5" delayMs={100}>
                <div className="group flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-gradient-to-br from-[#F0FDFA] to-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-teal-300/80 hover:shadow-[0_18px_40px_rgba(13,148,136,0.09)] sm:p-7">
                  <div>
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0D9488] text-white shadow-sm">
                      <QrCode className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 font-editorial text-[21px] font-bold text-slate-950">
                      Verified Attendance &amp; 90s Rotating QR
                    </h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
                      Keep teacher work logs separate from classroom registers. Rotating zero-PII QR tokens record
                      check-in evidence while teacher finalization and audited corrections stay mandatory.
                    </p>
                  </div>

                  <div className="mt-6 rounded-2xl border border-teal-200/70 bg-white p-3.5 shadow-xs">
                    <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                      <span>Zero-PII Session Check-In</span>
                      <span className="font-mono text-teal-700">90s TTL</span>
                    </div>
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-teal-100">
                      <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#0D9488] to-[#06B6D4] transition-all duration-500 group-hover:w-11/12" />
                    </div>
                  </div>
                </div>
              </Reveal>

              {/* Bento 3 (5 cols): Transactional Manual INR Fee Ledger */}
              <Reveal className="min-w-0 md:col-span-5" delayMs={60}>
                <div className="group flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-gradient-to-br from-[#FFF7ED] to-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-orange-300/80 hover:shadow-[0_18px_40px_rgba(249,115,22,0.09)] sm:p-7">
                  <div>
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F97316] text-white shadow-sm">
                      <IndianRupee className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 font-editorial text-[21px] font-bold text-slate-950">
                      Transactional INR Fee Ledger &amp; Receipts
                    </h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
                      Configure course fee plans, installments, and approved concessions with exact decimal arithmetic.
                      Record cash, manual UPI, bank, or cheque payments with concurrency-safe receipts and
                      approval-gated reversals.
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold text-orange-900">
                    <span className="rounded-lg border border-orange-200/80 bg-white px-2.5 py-1.5">
                      Decimal INR Precision
                    </span>
                    <span className="rounded-lg border border-orange-200/80 bg-white px-2.5 py-1.5">
                      Printable Receipts
                    </span>
                    <span className="rounded-lg border border-orange-200/80 bg-white px-2.5 py-1.5">
                      Audited Reversals
                    </span>
                  </div>
                </div>
              </Reveal>

              {/* Bento 4 (Wide 7 cols): Private Study Library, Homework & Timed Exams */}
              <Reveal className="min-w-0 md:col-span-7" delayMs={120}>
                <div className="group flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-slate-50/70 p-6 transition-all duration-300 hover:-translate-y-1 hover:border-indigo-300/80 hover:bg-white hover:shadow-[0_18px_40px_rgba(79,70,229,0.08)] sm:p-7">
                  <div>
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#4F46E5] text-white shadow-sm">
                      <FileCheck2 className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 font-editorial text-[21px] font-bold text-slate-950">
                      Private Study Library, Homework &amp; Timed Assessments
                    </h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600">
                      Store chapter PDFs and worksheets in ClamAV-scanned private S3 storage, manage batch homework
                      submissions with teacher grading queues, and run immutable versioned question-bank exams with
                      server-authoritative timers and autosave.
                    </p>
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {[
                      { icon: FolderLock, label: "ClamAV Scanned S3", sub: "Quarantine before access" },
                      { icon: BookOpen, label: "Offline PDF Reader", sub: "Inside Student App" },
                      { icon: CalendarClock, label: "Server-Timed Exams", sub: "Idempotent autosave" },
                    ].map((pill) => {
                      const Icon = pill.icon;
                      return (
                        <div
                          key={pill.label}
                          className="rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-colors group-hover:border-indigo-200/70"
                        >
                          <Icon className="h-4 w-4 text-[#4F46E5]" />
                          <p className="mt-2 text-xs font-bold text-slate-900">{pill.label}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{pill.sub}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Reveal>

              {/* Bento 5 (6 cols): Admissions & Bulk CSV */}
              <Reveal className="min-w-0 md:col-span-6" delayMs={60}>
                <div className="flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg sm:p-7">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                        <Users className="h-5 w-5" />
                      </span>
                      <h3 className="font-editorial text-[19px] font-bold text-slate-950">
                        Admissions CRM, Batches &amp; Dry-Run CSV Import
                      </h3>
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed text-slate-600">
                      Convert enquiries into branch enrollments, run row-locked batch capacity checks and historical
                      transfers, and bulk-import rosters safely with preview validation and formula-safe error reports.
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Bento 6 (6 cols): Notices, Reports & Audit Logs */}
              <Reveal className="min-w-0 md:col-span-6" delayMs={120}>
                <div className="flex h-full flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg sm:p-7">
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                        <Building2 className="h-5 w-5" />
                      </span>
                      <h3 className="font-editorial text-[19px] font-bold text-slate-950">
                        Targeted Notices Outbox &amp; Branch-Scoped Analytics
                      </h3>
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed text-slate-600">
                      Broadcast notices to specific branches, batches, students, or verified guardians via a
                      transactional outbox, and export scoped CSV reports for enrollment, attendance, marks, and fee
                      collections.
                    </p>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* SECTION 4 — ROLE-AWARE BROWSER WORKSPACES */}
        <section id="workspaces" className="border-t border-slate-100 bg-[#F8FAFC] py-16 sm:py-22">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div className="max-w-2xl">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#0D9488]">
                    Role-Aware Browser Panels
                  </p>
                  <h2 className="mt-2.5 font-editorial text-[28px] font-extrabold tracking-[-0.03em] text-slate-950 sm:text-[36px]">
                    Four tailored workspaces on one unified account.
                  </h2>
                </div>
                <Link
                  href={workspaceHref}
                  className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                >
                  {me ? "Open your workspace" : "Go to sign in"}
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
              </div>
            </Reveal>

            <div className="mt-9 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WORKSPACE_SURFACES.map((ws, idx) => (
                <Reveal key={ws.name} delayMs={idx * 70}>
                  <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                    <div className={`h-1.5 w-full bg-gradient-to-r ${ws.accent}`} />
                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="font-editorial text-[17.5px] font-bold text-slate-950">{ws.name}</h3>
                      <p className="mt-1.5 text-xs font-semibold text-[#2563EB]">{ws.roles}</p>
                      <p className="mt-3 text-[13.5px] leading-relaxed text-slate-600">{ws.detail}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5 — NATIVE ANDROID APPS WITH LIFESTYLE PHOTOGRAPHY */}
        <section id="apps" className="bg-white py-16 sm:py-22">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#2563EB]">
                  Native Android Releases · v1.1.0
                </p>
                <h2 className="mt-2.5 font-editorial text-[28px] font-extrabold tracking-[-0.03em] text-slate-950 sm:text-[38px]">
                  Dedicated Student &amp; Parent apps built to install side by side.
                </h2>
                <p className="mt-2.5 text-[15.5px] leading-relaxed text-slate-600">
                  Both signed Android apps include a built-in SHA-256 verified in-app auto-updater so new releases
                  install effortlessly right from inside the app.
                </p>
              </div>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-7 lg:grid-cols-2">
              {/* Student App Card */}
              <Reveal delayMs={40}>
                <div className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_rgba(37,99,235,0.12)]">
                  <div className="relative overflow-hidden bg-slate-100">
                    <img
                      src="/images/student-study.jpg"
                      alt="Student studying with live class and offline notes on the Tri-Edu Student app"
                      width={960}
                      height={720}
                      className="aspect-[16/10] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                    />
                    <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-white/92 px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] shadow-sm backdrop-blur-md">
                      <GraduationCap className="h-3.5 w-3.5" />
                      com.triedu.student · v1.1.0
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-editorial text-[22px] font-extrabold text-slate-950">
                          Tri-Edu Student App
                        </h3>
                        <span className="font-mono text-xs font-semibold text-slate-500">45.7 MB · Android 8.0+</span>
                      </div>
                      <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-600">
                        Join LiveKit classes directly inside the app, open and download authorized study PDFs for
                        offline revision, attempt timed exams with autosave, and view published report cards.
                      </p>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                      <a
                        href="/downloads/tri-edu-student-v1.1.0.apk"
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-6 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:w-auto"
                      >
                        <Download className="h-4 w-4" />
                        Download Student APK
                      </a>
                      <span className="text-xs font-medium text-slate-500">SHA-256 In-App Updater</span>
                    </div>
                  </div>
                </div>
              </Reveal>

              {/* Parent App Card */}
              <Reveal delayMs={120}>
                <div className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.06)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_rgba(13,148,136,0.12)]">
                  <div className="relative overflow-hidden bg-slate-100">
                    <img
                      src="/images/parent-connect.jpg"
                      alt="Parent and teenager reviewing verified attendance and marks on the Tri-Edu Parent app"
                      width={960}
                      height={720}
                      className="aspect-[16/10] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                    />
                    <div className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-white/92 px-3.5 py-1.5 text-xs font-bold text-[#0F766E] shadow-sm backdrop-blur-md">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      com.triedu.parent · v1.1.0
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6 sm:p-7">
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-editorial text-[22px] font-extrabold text-slate-950">
                          Tri-Edu Parent App
                        </h3>
                        <span className="font-mono text-xs font-semibold text-slate-500">45.8 MB · Side-by-side</span>
                      </div>
                      <p className="mt-2.5 text-[14.5px] leading-relaxed text-slate-600">
                        Zero camera or microphone permissions. Switch cleanly between institute-verified children to
                        track attendance logs, exam schedules, published marks, institute notices, and fee receipts.
                      </p>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                      <a
                        href="/downloads/tri-edu-parent-v1.1.0.apk"
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0D9488] to-[#0F766E] px-6 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:w-auto"
                      >
                        <Download className="h-4 w-4" />
                        Download Parent APK
                      </a>
                      <span className="text-xs font-medium text-slate-500">SHA-256 In-App Updater</span>
                    </div>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* SECTION 6 — MODERN DEEP-NAVY SECURITY ARCHITECTURE */}
        <section id="security" className="relative overflow-hidden bg-[#0B1120] py-16 text-white sm:py-22">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 h-72 w-[620px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl"
          />

          <div className="relative mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-400">
                  Security &amp; Multi-Tenant Architecture
                </p>
                <h2 className="mt-2.5 font-editorial text-[28px] font-extrabold tracking-[-0.03em] text-white sm:text-[38px]">
                  Every institute isolated down to the database row.
                </h2>
                <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">
                  Built from day one so coaching centers never risk cross-institute leaks, unverified guardian claims,
                  or silently altered financial and academic records.
                </p>
              </div>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {SECURITY_CARDS.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <Reveal key={card.title} delayMs={idx * 75}>
                    <div className="group h-full rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-blue-400/35 hover:bg-white/[0.06]">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-teal-300 transition-transform duration-300 group-hover:scale-105">
                        <Icon className="h-5 w-5" />
                      </div>
                      <h3 className="mt-4 font-editorial text-[17.5px] font-bold text-white">{card.title}</h3>
                      <p className="mt-2 text-[14px] leading-relaxed text-slate-300">{card.body}</p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 7 — VIBRANT CLOSING CTA BANNER */}
        <section className="bg-white py-14 sm:py-18">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
            <Reveal>
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#0F766E] p-7 text-white shadow-[0_20px_50px_rgba(15,23,42,0.16)] sm:p-11">
                <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="flex items-start gap-4">
                    <TriEduMark size={52} variant="dark" className="hidden sm:inline-flex" />
                    <div>
                      <h2 className="font-editorial text-[24px] font-extrabold tracking-[-0.025em] text-white sm:text-[32px]">
                        Ready to open your Tri-Edu workspace?
                      </h2>
                      <p className="mt-1.5 max-w-xl text-[15px] text-blue-100/90">
                        Sign in to manage your coaching center, host live classes, or download the latest Student and
                        Parent Android apps.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={workspaceHref}
                      className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-[#0F172A] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-50"
                    >
                      {me ? "Open Your Workspace" : "Sign In"}
                      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                    </Link>
                    <Link
                      href="/reset-password"
                      className="inline-flex h-12 items-center rounded-full border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                    >
                      Reset Password
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      {/* CLEAN MODERN FOOTER */}
      <footer className="border-t border-slate-200/80 bg-[#F8FAFC]">
        <div className="mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 sm:col-span-2">
              <TriEduWordmark variant="color" size="md" subtitle="Teacher · Student · Parent" />
              <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-slate-600">
                Commercial multi-tenant coaching ERP, learning management system, live interactive classrooms, and
                dedicated Android apps built for students and parents.
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Product</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-slate-600">
                <li>
                  <a href="#triad" className="transition-colors hover:text-[#2563EB]">
                    The Tri-Edu Triad
                  </a>
                </li>
                <li>
                  <a href="#platform" className="transition-colors hover:text-[#2563EB]">
                    Platform Features
                  </a>
                </li>
                <li>
                  <a href="#workspaces" className="transition-colors hover:text-[#2563EB]">
                    Browser Workspaces
                  </a>
                </li>
                <li>
                  <a href="#security" className="transition-colors hover:text-[#2563EB]">
                    Security &amp; RLS
                  </a>
                </li>
              </ul>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Access &amp; Apps</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-slate-600">
                <li>
                  <Link href="/login" className="transition-colors hover:text-[#2563EB]">
                    Workspace Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/reset-password" className="transition-colors hover:text-[#2563EB]">
                    Password Recovery
                  </Link>
                </li>
                <li>
                  <a href="/downloads/tri-edu-student-v1.1.0.apk" className="transition-colors hover:text-[#2563EB]">
                    Student Android APK (v1.1.0)
                  </a>
                </li>
                <li>
                  <a href="/downloads/tri-edu-parent-v1.1.0.apk" className="transition-colors hover:text-[#0D9488]">
                    Parent Android APK (v1.1.0)
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-6 text-xs text-slate-500">
            <p>Tri-Edu — Multi-Tenant Coaching ERP, LMS &amp; Live Classrooms</p>
            <p>Teacher · Student · Parent</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
