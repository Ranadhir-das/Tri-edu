"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeftRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CreditCard,
  FileCheck2,
  FileQuestion,
  FolderLock,
  GitBranch,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  NotebookPen,
  Settings,
  ShieldCheck,
  UserCheck,
  UserCircle,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  futureGate?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export function AppShell({
  surface,
  children,
}: {
  surface: "platform" | "institute" | "teacher" | "student";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, logout, hasPermission } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navGroups: NavGroup[] = (() => {
    if (surface === "platform") {
      return [
        {
          title: "Platform Operations",
          items: [
            { label: "Overview", href: "/platform", icon: LayoutDashboard },
            { label: "Institutes", href: "/platform/institutes", icon: Building2 },
            { label: "SaaS Plans", href: "/platform/plans", icon: CreditCard },
            { label: "Support Grants", href: "/platform/support-grants", icon: KeyRound },
            { label: "Platform Audit", href: "/platform/audit", icon: ClipboardList },
            { label: "System Health", href: "/platform/health", icon: Activity },
          ],
        },
      ];
    }
    if (surface === "student") {
      return [
        {
          title: "Student Learning",
          items: [
            { label: "Learn & Homework", href: "/student/learn", icon: BookOpen },
            { label: "Live Classrooms", href: "/student/live-classes", icon: Video },
            { label: "Results & Progress", href: "/student/results", icon: Award },
          ],
        },
        {
          title: "Account",
          items: [{ label: "Account & Sessions", href: "/account", icon: UserCircle }],
        },
      ];
    }
    if (surface === "teacher") {
      return [
        {
          title: "Faculty Daily",
          items: [
            { label: "Dashboard & Classes", href: "/teacher", icon: LayoutDashboard },
            { label: "Live Classrooms", href: "/institute/live-classes", icon: Video },
            { label: "Classroom Attendance", href: "/institute/attendance", icon: ClipboardCheck },
            { label: "Work Attendance", href: "/institute/attendance/staff", icon: Clock },
            { label: "Notices Inbox", href: "/institute/notices", icon: Bell },
          ],
        },
        {
          title: "Teaching & Assessments",
          items: [
            { label: "Learning Resources", href: "/institute/resources", icon: FolderLock },
            { label: "Homework & Grading", href: "/institute/assignments", icon: NotebookPen },
            { label: "Question Bank", href: "/institute/question-bank", icon: FileQuestion },
            { label: "Examinations", href: "/institute/exams", icon: FileCheck2 },
            { label: "Results Review", href: "/institute/results", icon: Award },
          ],
        },
        {
          title: "Account",
          items: [{ label: "Account & MFA", href: "/account", icon: UserCircle }],
        },
      ];
    }

    // Institute ERP — logically grouped & strictly filtered by active server-side permissions
    const groups: NavGroup[] = [
      {
        title: "Workspace",
        items: [{ label: "Overview", href: "/institute", icon: LayoutDashboard }],
      },
    ];

    const peopleItems: NavItem[] = [];
    if (hasPermission("admissions.read") || hasPermission("admissions.manage")) {
      peopleItems.push({ label: "Admissions CRM", href: "/institute/admissions", icon: UserPlus });
      peopleItems.push({ label: "Students", href: "/institute/students", icon: GraduationCap });
      peopleItems.push({ label: "Guardians", href: "/institute/guardians", icon: UserCheck });
    }
    if (hasPermission("academics.read")) {
      peopleItems.push({ label: "Teachers", href: "/institute/teachers", icon: Users });
    }
    if (peopleItems.length > 0) {
      groups.push({ title: "Admissions & People", items: peopleItems });
    }

    const academicItems: NavItem[] = [];
    if (hasPermission("academics.read")) {
      academicItems.push({ label: "Academics & Rooms", href: "/institute/academics", icon: BookOpen });
      academicItems.push({ label: "Batches", href: "/institute/batches", icon: Layers });
      academicItems.push({ label: "Timetable & Classes", href: "/institute/timetable", icon: CalendarClock });
    }
    if (hasPermission("live.session.host") || hasPermission("academics.manage")) {
      academicItems.push({ label: "Live Classrooms", href: "/institute/live-classes", icon: Video });
    }
    if (hasPermission("attendance.manage")) {
      academicItems.push({ label: "Student Attendance", href: "/institute/attendance", icon: ClipboardCheck });
    }
    if (hasPermission("attendance.staff.submit") || hasPermission("attendance.manage")) {
      academicItems.push({ label: "Staff Attendance", href: "/institute/attendance/staff", icon: Clock });
    }
    if (academicItems.length > 0) {
      groups.push({ title: "Academics & Attendance", items: academicItems });
    }

    const lmsItems: NavItem[] = [];
    if (hasPermission("lms.content.manage") || hasPermission("assessments.manage")) {
      lmsItems.push({ label: "Learning Overview", href: "/institute/learning", icon: BookOpen });
    }
    if (hasPermission("lms.content.manage") || hasPermission("lms.content.read")) {
      lmsItems.push({ label: "Resource Library", href: "/institute/resources", icon: FolderLock });
      lmsItems.push({ label: "Homework", href: "/institute/assignments", icon: NotebookPen });
    }
    if (hasPermission("assessments.manage")) {
      lmsItems.push({ label: "Question Bank", href: "/institute/question-bank", icon: FileQuestion });
      lmsItems.push({ label: "Examinations", href: "/institute/exams", icon: FileCheck2 });
    }
    if (hasPermission("assessments.result.read") || hasPermission("assessments.result.publish")) {
      lmsItems.push({ label: "Results & Amendments", href: "/institute/results", icon: Award });
    }
    if (lmsItems.length > 0) {
      groups.push({ title: "LMS & Assessments", items: lmsItems });
    }

    const opsItems: NavItem[] = [];
    if (hasPermission("finance.read") || hasPermission("finance.manage")) {
      opsItems.push({ label: "Fees & Ledger", href: "/institute/fees", icon: IndianRupee });
    }
    if (hasPermission("notifications.read") || hasPermission("notifications.manage")) {
      opsItems.push({ label: "Notices", href: "/institute/notices", icon: Bell });
    }
    if (hasPermission("reports.read")) {
      opsItems.push({ label: "Reports", href: "/institute/reports", icon: BarChart3 });
    }
    if (opsItems.length > 0) {
      groups.push({ title: "Finance & Reports", items: opsItems });
    }

    const adminItems: NavItem[] = [];
    if (hasPermission("tenancy.branch.read")) {
      adminItems.push({ label: "Branches", href: "/institute/branches", icon: GitBranch });
    }
    if (hasPermission("tenancy.membership.read")) {
      adminItems.push({ label: "Staff & Directory", href: "/institute/staff", icon: Users });
    }
    if (hasPermission("tenancy.role.read")) {
      adminItems.push({ label: "Roles & Access", href: "/institute/roles", icon: ShieldCheck });
    }
    if (hasPermission("tenancy.institute.manage")) {
      adminItems.push({ label: "Settings", href: "/institute/settings", icon: Settings });
    }
    if (hasPermission("audit.tenant.read")) {
      adminItems.push({ label: "Audit Log", href: "/institute/audit", icon: ClipboardList });
    }
    if (adminItems.length > 0) {
      groups.push({ title: "Administration", items: adminItems });
    }
    return groups;
  })();

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const contextHeading =
    surface === "platform"
      ? "Platform Console"
      : me?.active_membership?.institute_name || "Institute Workspace";

  const roleBadge =
    surface === "platform"
      ? "Super Admin"
      : me?.active_membership?.role_name || "Unselected";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      <div className="flex h-14 items-center justify-between border-b border-slate-800 px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0F766E] text-xs font-bold text-white">
            EP
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-white">EdTech Platform</p>
            <p className="text-[11px] text-slate-400">
              {surface === "platform"
                ? "SaaS Operations"
                : surface === "teacher"
                  ? "Faculty Panel"
                  : surface === "student"
                    ? "Student Portal"
                    : "Institute ERP"}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="rounded p-1 text-slate-400 hover:text-white lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3" aria-label="Workspace navigation">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.title}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/platform" ||
                item.href === "/institute" ||
                item.href === "/teacher" ||
                item.href === "/institute/attendance"
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex items-center justify-between rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#1E293B] text-white ring-1 ring-[#0F766E]/60"
                      : "text-slate-300 hover:bg-[#1E293B]/60 hover:text-white"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.futureGate ? (
                    <span className="shrink-0 whitespace-nowrap rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                      {item.futureGate}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-3 space-y-1">
        <Link
          href="/select-membership"
          className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#1E293B] hover:text-white"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Switch Workspace / Role
        </Link>
        <Link
          href="/account"
          className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#1E293B] hover:text-white"
        >
          <UserCircle className="h-3.5 w-3.5" />
          Account, MFA &amp; Sessions
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-950/50 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FA] text-[#0B1324] print:block print:bg-white">
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block print:hidden">
        {sidebarContent}
      </aside>

      {mobileNavOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#CBD5E1] bg-white px-4 lg:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md border border-[#CBD5E1] p-1.5 text-[#334155] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#0B1324]">{contextHeading}</span>
              <StatusBadge label={roleBadge} variant="info" />
              {surface !== "platform" && me?.active_membership && !me.active_membership.all_branches_access ? (
                <span className="rounded border border-[#CBD5E1] bg-[#F1F5F9] px-2 py-0.5 text-xs text-[#475569]">
                  {me.active_membership.branch_ids.length} Branch Scoped
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3 text-right">
            {me ? (
              <div className="hidden sm:block">
                <p className="text-xs font-medium text-[#0B1324]">{me.user.full_name}</p>
                <p className="text-[11px] text-[#64748B]">{me.user.email}</p>
              </div>
            ) : null}
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 lg:p-6 print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
