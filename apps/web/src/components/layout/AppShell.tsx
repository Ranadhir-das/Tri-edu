"use client";

import React, { useEffect, useState } from "react";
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
  PanelLeftClose,
  PanelLeftOpen,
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

function getInitials(name?: string | null, email?: string | null): string {
  const cleanedName = (name || "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim();
  const source = cleanedName || (email || "TE").split("@")[0].trim() || "TE";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Close mobile drawer cleanly on Escape key
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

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

  const surfaceSubtitle =
    surface === "platform"
      ? "SaaS Operations"
      : surface === "teacher"
        ? "Faculty Panel"
        : surface === "student"
          ? "Student Portal"
          : "Institute ERP";

  const contextHeading =
    surface === "platform"
      ? "Platform Console"
      : me?.active_membership?.institute_name || "Institute Workspace";

  const roleBadge =
    surface === "platform"
      ? "Super Admin"
      : me?.active_membership?.role_name || "Unselected";

  const initials = getInitials(me?.user.full_name, me?.user.email);

  const renderSidebar = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex h-full flex-col bg-[#0C1425] text-slate-200 select-none">
        {/* Fixed Sidebar Brand Header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-800/90 ${
            compact ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-xs font-bold tracking-tight text-white shadow-xs ring-1 ring-teal-400/25">
              TE
            </div>
            {!compact ? (
              <div className="min-w-0 leading-tight">
                <p className="truncate text-sm font-semibold tracking-tight text-white">Tri - Edu</p>
                <p className="truncate text-[11px] font-medium text-slate-400">{surfaceSubtitle}</p>
              </div>
            ) : null}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          ) : !compact ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Fixed Active Context Chip (when expanded) */}
        {!compact ? (
          <div className="shrink-0 px-3 pt-3 pb-1">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#14B8A6]" aria-hidden="true" />
                <p className="truncate text-xs font-semibold text-slate-100">{contextHeading}</p>
              </div>
              <p className="mt-0.5 truncate pl-4 text-[11px] text-slate-400">{roleBadge}</p>
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 justify-center border-b border-slate-800/60 py-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Independently Scrollable Sidebar Navigation */}
        <nav
          className="ed-scrollbar-dark flex-1 min-h-0 space-y-5 overflow-y-auto px-3 py-3"
          aria-label="Workspace navigation"
        >
          {navGroups.map((group, groupIdx) => (
            <div key={group.title} className="space-y-1">
              {!compact ? (
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                  {group.title}
                </p>
              ) : groupIdx > 0 ? (
                <div className="mx-2 mb-2 border-t border-slate-800/80" />
              ) : null}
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
                    title={compact ? item.label : undefined}
                    onClick={() => setMobileNavOpen(false)}
                    className={`group flex items-center rounded-lg text-[13px] font-medium transition-all ${
                      compact ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                    } ${
                      isActive
                        ? "bg-[#16223A] text-white shadow-[inset_3px_0_0_#14B8A6] ring-1 ring-white/10"
                        : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <span className={`flex min-w-0 items-center ${compact ? "" : "gap-2.5"}`}>
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive ? "text-[#2DD4BF]" : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                      {!compact ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!compact && item.futureGate ? (
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                        {item.futureGate}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Fixed Bottom Sidebar Utility Footer */}
        <div className="shrink-0 space-y-1 border-t border-slate-800/90 bg-[#0A1120] p-3">
          <Link
            href="/select-membership"
            title={compact ? "Switch Workspace / Role" : undefined}
            onClick={() => setMobileNavOpen(false)}
            className={`flex items-center rounded-lg text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white ${
              compact ? "justify-center p-2" : "gap-2.5 px-2.5 py-2"
            }`}
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-slate-400" />
            {!compact ? <span className="truncate">Switch Workspace / Role</span> : null}
          </Link>
          <Link
            href="/account"
            title={compact ? "Account, MFA & Sessions" : undefined}
            onClick={() => setMobileNavOpen(false)}
            className={`flex items-center rounded-lg text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white ${
              compact ? "justify-center p-2" : "gap-2.5 px-2.5 py-2"
            }`}
          >
            <UserCircle className="h-4 w-4 shrink-0 text-slate-400" />
            {!compact ? <span className="truncate">Account, MFA &amp; Sessions</span> : null}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign Out"
            title={compact ? "Sign Out" : undefined}
            className={`flex w-full items-center rounded-lg text-xs font-medium text-rose-300 transition-colors hover:bg-rose-950/60 hover:text-rose-200 ${
              compact ? "justify-center p-2" : "gap-2.5 px-2.5 py-2"
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!compact ? <span className="truncate">Sign Out</span> : null}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F4F6F9] text-[#0B1324] print:block print:h-auto print:overflow-visible print:bg-white">
      {/* Fixed Desktop Sidebar */}
      <aside
        className={`hidden h-full shrink-0 border-r border-slate-800/90 transition-[width] duration-200 lg:block print:hidden ${
          sidebarCollapsed ? "w-[72px]" : "w-[264px]"
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="h-full w-[280px] max-w-[85vw] shrink-0 shadow-2xl">{renderSidebar(true)}</div>
          <div
            className="flex-1 bg-slate-950/55 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      ) : null}

      {/* Right Column: Fixed Header + Scrollable Main + Fixed Footer */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        {/* Fixed Top Header Bar */}
        <header className="z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur-xs sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] transition-colors hover:bg-[#F8FAFC] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold tracking-tight text-[#0B1324] sm:text-[15px]">
                {contextHeading}
              </span>
              <span className="shrink-0">
                <StatusBadge label={roleBadge} variant="info" />
              </span>
              {surface !== "platform" && me?.active_membership && !me.active_membership.all_branches_access ? (
                <span className="hidden shrink-0 items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569] md:inline-flex">
                  {me.active_membership.branch_ids.length} Branch Scoped
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {me ? (
              <Link
                href="/account"
                className="flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-[#E2E8F0] hover:bg-[#F8FAFC]"
              >
                <div className="hidden max-w-[190px] text-right leading-tight sm:block">
                  <p className="truncate text-xs font-semibold text-[#0B1324]">{me.user.full_name}</p>
                  <p className="truncate text-[11px] text-[#64748B]">{me.user.email}</p>
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F172A] text-xs font-semibold text-white">
                  {initials}
                </div>
              </Link>
            ) : null}
          </div>
        </header>

        {/* Independently Scrollable Workspace Content */}
        <main
          id="main-content"
          className="ed-scrollbar flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6 lg:px-8 print:overflow-visible print:p-0"
        >
          <div className="mx-auto w-full max-w-[1440px] min-w-0">{children}</div>
        </main>

        {/* Fixed Slim Operational Footer */}
        <footer className="shrink-0 border-t border-[#E2E8F0] bg-white px-4 py-2 sm:px-6 lg:px-8 print:hidden">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F766E]" aria-hidden="true" />
              <span className="truncate font-medium text-[#334155]">{contextHeading}</span>
              <span className="hidden sm:inline text-[#CBD5E1]">|</span>
              <span className="hidden sm:inline">Tenant-isolated session</span>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Link href="/select-membership" className="hover:text-[#0B1324] hover:underline">
                Workspaces
              </Link>
              <Link href="/account" className="hover:text-[#0B1324] hover:underline">
                Security
              </Link>
              <span className="hidden md:inline text-[#CBD5E1]">·</span>
              <span className="hidden md:inline font-medium text-[#475569]">Tri - Edu</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
