"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronsUpDown,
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
import { cleanDisplayName } from "@/lib/formatters";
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
  const cleanedName = cleanDisplayName(name, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim();
  const source = cleanedName || (email || "TE").split("@")[0].trim() || "TE";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const SURFACE_THEME = {
  institute: {
    brandBg: "bg-[#1B439B]",
    activeRow: "bg-[#EEF3FF] text-[#1B439B] font-semibold",
    activeIcon: "text-[#1B439B]",
    avatarBg: "bg-[#EEF3FF] text-[#1B439B] border-[#D5E1FC]",
    subtitle: "Coaching ERP",
  },
  teacher: {
    brandBg: "bg-[#0F6B61]",
    activeRow: "bg-[#EAF7F4] text-[#0F6B61] font-semibold",
    activeIcon: "text-[#0F6B61]",
    avatarBg: "bg-[#EAF7F4] text-[#0F6B61] border-[#C5E8DF]",
    subtitle: "Faculty Desk",
  },
  platform: {
    brandBg: "bg-[#181B20]",
    activeRow: "bg-[#EFEFED] text-[#14171A] font-semibold",
    activeIcon: "text-[#14171A]",
    avatarBg: "bg-[#EFEFED] text-[#14171A] border-[#DCDCD6]",
    subtitle: "Platform Admin",
  },
  student: {
    brandBg: "bg-[#1B439B]",
    activeRow: "bg-[#EEF3FF] text-[#1B439B] font-semibold",
    activeIcon: "text-[#1B439B]",
    avatarBg: "bg-[#EEF3FF] text-[#1B439B] border-[#D5E1FC]",
    subtitle: "Student Desk",
  },
} as const;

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

  const palette = SURFACE_THEME[surface];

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
          title: "Operations",
          items: [
            { label: "Overview", href: "/platform", icon: LayoutDashboard },
            { label: "Institutes", href: "/platform/institutes", icon: Building2 },
            { label: "SaaS Plans", href: "/platform/plans", icon: CreditCard },
            { label: "Support Grants", href: "/platform/support-grants", icon: KeyRound },
          ],
        },
        {
          title: "Governance",
          items: [
            { label: "Platform Audit", href: "/platform/audit", icon: ClipboardList },
            { label: "System Health", href: "/platform/health", icon: Activity },
          ],
        },
      ];
    }
    if (surface === "student") {
      return [
        {
          title: "Study",
          items: [
            { label: "Learn & Homework", href: "/student/learn", icon: BookOpen },
            { label: "Live Classrooms", href: "/student/live-classes", icon: Video },
            { label: "Results & Marks", href: "/student/results", icon: Award },
          ],
        },
      ];
    }
    if (surface === "teacher") {
      return [
        {
          title: "Teaching",
          items: [
            { label: "Today & Schedule", href: "/teacher", icon: LayoutDashboard },
            { label: "Live Classrooms", href: "/institute/live-classes", icon: Video },
            { label: "Student Attendance", href: "/institute/attendance", icon: ClipboardCheck },
            { label: "Shift Attendance", href: "/institute/attendance/staff", icon: Clock },
            { label: "Notices", href: "/institute/notices", icon: Bell },
          ],
        },
        {
          title: "Coursework",
          items: [
            { label: "Study Materials", href: "/institute/resources", icon: FolderLock },
            { label: "Homework", href: "/institute/assignments", icon: NotebookPen },
            { label: "Question Bank", href: "/institute/question-bank", icon: FileQuestion },
            { label: "Examinations", href: "/institute/exams", icon: FileCheck2 },
            { label: "Results", href: "/institute/results", icon: Award },
          ],
        },
      ];
    }

    const groups: NavGroup[] = [
      {
        title: "Overview",
        items: [{ label: "Dashboard", href: "/institute", icon: LayoutDashboard }],
      },
    ];

    const peopleItems: NavItem[] = [];
    if (hasPermission("admissions.read") || hasPermission("admissions.manage")) {
      peopleItems.push({ label: "Admissions", href: "/institute/admissions", icon: UserPlus });
      peopleItems.push({ label: "Students", href: "/institute/students", icon: GraduationCap });
      peopleItems.push({ label: "Guardians", href: "/institute/guardians", icon: UserCheck });
    }
    if (hasPermission("academics.read")) {
      peopleItems.push({ label: "Teachers", href: "/institute/teachers", icon: Users });
    }
    if (peopleItems.length > 0) {
      groups.push({ title: "People", items: peopleItems });
    }

    const academicItems: NavItem[] = [];
    if (hasPermission("academics.read")) {
      academicItems.push({ label: "Courses & Rooms", href: "/institute/academics", icon: BookOpen });
      academicItems.push({ label: "Batches", href: "/institute/batches", icon: Layers });
      academicItems.push({ label: "Timetable", href: "/institute/timetable", icon: CalendarClock });
    }
    if (hasPermission("live.session.host") || hasPermission("academics.manage")) {
      academicItems.push({ label: "Live Classes", href: "/institute/live-classes", icon: Video });
    }
    if (hasPermission("attendance.manage")) {
      academicItems.push({ label: "Attendance", href: "/institute/attendance", icon: ClipboardCheck });
    }
    if (hasPermission("attendance.staff.submit") || hasPermission("attendance.manage")) {
      academicItems.push({ label: "Staff Attendance", href: "/institute/attendance/staff", icon: Clock });
    }
    if (academicItems.length > 0) {
      groups.push({ title: "Academics", items: academicItems });
    }

    const lmsItems: NavItem[] = [];
    if (hasPermission("lms.content.manage") || hasPermission("assessments.manage")) {
      lmsItems.push({ label: "Learning Hub", href: "/institute/learning", icon: BookOpen });
    }
    if (hasPermission("lms.content.manage") || hasPermission("lms.content.read")) {
      lmsItems.push({ label: "Study Notes", href: "/institute/resources", icon: FolderLock });
      lmsItems.push({ label: "Homework", href: "/institute/assignments", icon: NotebookPen });
    }
    if (hasPermission("assessments.manage")) {
      lmsItems.push({ label: "Question Bank", href: "/institute/question-bank", icon: FileQuestion });
      lmsItems.push({ label: "Exams", href: "/institute/exams", icon: FileCheck2 });
    }
    if (hasPermission("assessments.result.read") || hasPermission("assessments.result.publish")) {
      lmsItems.push({ label: "Results", href: "/institute/results", icon: Award });
    }
    if (lmsItems.length > 0) {
      groups.push({ title: "Learning & Exams", items: lmsItems });
    }

    const opsItems: NavItem[] = [];
    if (hasPermission("finance.read") || hasPermission("finance.manage")) {
      opsItems.push({ label: "Fees & Receipts", href: "/institute/fees", icon: IndianRupee });
    }
    if (hasPermission("notifications.read") || hasPermission("notifications.manage")) {
      opsItems.push({ label: "Notices", href: "/institute/notices", icon: Bell });
    }
    if (hasPermission("reports.read")) {
      opsItems.push({ label: "Reports", href: "/institute/reports", icon: BarChart3 });
    }
    if (opsItems.length > 0) {
      groups.push({ title: "Operations", items: opsItems });
    }

    const adminItems: NavItem[] = [];
    if (hasPermission("tenancy.branch.read")) {
      adminItems.push({ label: "Branches", href: "/institute/branches", icon: GitBranch });
    }
    if (hasPermission("tenancy.membership.read")) {
      adminItems.push({ label: "Staff", href: "/institute/staff", icon: Users });
    }
    if (hasPermission("tenancy.role.read")) {
      adminItems.push({ label: "Roles", href: "/institute/roles", icon: ShieldCheck });
    }
    if (hasPermission("tenancy.institute.manage")) {
      adminItems.push({ label: "Settings", href: "/institute/settings", icon: Settings });
    }
    if (hasPermission("audit.tenant.read")) {
      adminItems.push({ label: "Audit Log", href: "/institute/audit", icon: ClipboardList });
    }
    if (adminItems.length > 0) {
      groups.push({ title: "Settings", items: adminItems });
    }
    return groups;
  })();

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const contextHeading =
    surface === "platform"
      ? "Tri - Edu Platform"
      : cleanDisplayName(me?.active_membership?.institute_name, "Institute");

  const roleLabel =
    surface === "platform"
      ? "Super Admin"
      : me?.active_membership?.role_name || "Workspace";

  const userDisplay = cleanDisplayName(me?.user.full_name, me?.user.email || "Account");
  const initials = getInitials(me?.user.full_name, me?.user.email);

  const renderSidebar = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && sidebarCollapsed;
    return (
      <div className="flex h-full flex-col bg-[#FBFAF8] text-[#14171A] select-none">
        {/* Top Brand Bar */}
        <div
          className={`flex h-14 shrink-0 items-center ${
            compact ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tracking-tight text-white ${palette.brandBg}`}
            >
              TE
            </div>
            {!compact ? (
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[14px] font-bold tracking-tight text-[#14171A]">Tri - Edu</p>
                <p className="truncate text-[11px] font-medium text-[#717680]">{palette.subtitle}</p>
              </div>
            ) : null}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-[#525866] transition-colors hover:bg-[#F1F0EC] hover:text-[#14171A]"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          ) : !compact ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="rounded-lg p-1.5 text-[#717680] transition-colors hover:bg-[#F1F0EC] hover:text-[#14171A]"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Single Clean Interactive Workspace Switcher */}
        {!compact ? (
          <div className="shrink-0 px-3 pb-2">
            <Link
              href="/select-membership"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E5E0] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(20,23,26,0.03)] transition-colors hover:border-[#D4D3CC]"
            >
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold text-[#14171A]">{contextHeading}</p>
                <p className="truncate text-[11px] text-[#717680]">{roleLabel}</p>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[#868C98]" />
            </Link>
          </div>
        ) : (
          <div className="flex shrink-0 justify-center pb-2">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="rounded-lg p-2 text-[#717680] transition-colors hover:bg-[#F1F0EC] hover:text-[#14171A]"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Calm Scrollable Navigation */}
        <nav
          className="ed-scrollbar-dark flex-1 min-h-0 space-y-5 overflow-y-auto px-3 py-2"
          aria-label="Workspace navigation"
        >
          {navGroups.map((group, groupIdx) => (
            <div key={group.title} className="space-y-0.5">
              {!compact ? (
                <p className="px-2.5 pb-1.5 text-[11px] font-semibold text-[#868C98]">
                  {group.title}
                </p>
              ) : groupIdx > 0 ? (
                <div className="mx-2 mb-2 border-t border-[#E6E5E0]" />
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
                    className={`group flex items-center rounded-lg text-[13.5px] transition-colors ${
                      compact ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                    } ${
                      isActive
                        ? palette.activeRow
                        : "font-medium text-[#525866] hover:bg-[#F1F0EC] hover:text-[#14171A]"
                    }`}
                  >
                    <span className={`flex min-w-0 items-center ${compact ? "" : "gap-2.5"}`}>
                      <Icon
                        className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                          isActive ? palette.activeIcon : "text-[#717680] group-hover:text-[#14171A]"
                        }`}
                      />
                      {!compact ? <span className="truncate">{item.label}</span> : null}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Quiet Bottom Account Controls */}
        <div className="shrink-0 space-y-0.5 border-t border-[#E6E5E0] p-2.5">
          <Link
            href="/account"
            title={compact ? "Account & Security" : undefined}
            onClick={() => setMobileNavOpen(false)}
            className={`flex items-center rounded-lg text-[13px] font-medium text-[#525866] transition-colors hover:bg-[#F1F0EC] hover:text-[#14171A] ${
              compact ? "justify-center p-2" : "gap-2.5 px-2.5 py-2"
            }`}
          >
            <UserCircle className="h-[17px] w-[17px] shrink-0 text-[#717680]" />
            {!compact ? <span className="truncate">Account &amp; Security</span> : null}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign Out"
            title={compact ? "Sign Out" : undefined}
            className={`flex w-full items-center rounded-lg text-[13px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] ${
              compact ? "justify-center p-2" : "gap-2.5 px-2.5 py-2"
            }`}
          >
            <LogOut className="h-[17px] w-[17px] shrink-0" />
            {!compact ? <span className="truncate">Sign Out</span> : null}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F6F6F4] text-[#14171A] print:block print:h-auto print:overflow-visible print:bg-white">
      {/* Fixed Desktop Sidebar */}
      <aside
        className={`hidden h-full shrink-0 border-r border-[#E6E5E0] transition-[width] duration-200 lg:block print:hidden ${
          sidebarCollapsed ? "w-[68px]" : "w-[244px]"
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="h-full w-[268px] max-w-[85vw] shrink-0 shadow-2xl">{renderSidebar(true)}</div>
          <div
            className="flex-1 bg-[#14171A]/40 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E6E5E0] bg-white px-4 sm:px-6 lg:px-8 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] text-[#14171A] transition-colors hover:bg-[#F1F0EC] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="truncate text-[14px] font-semibold text-[#14171A]">{contextHeading}</span>
              <span className="hidden text-[#D4D3CC] sm:inline">/</span>
              <span className="hidden text-[13px] text-[#525866] sm:inline">{roleLabel}</span>
              {surface !== "platform" && me?.active_membership && !me.active_membership.all_branches_access ? (
                <span className="hidden md:inline-flex">
                  <StatusBadge
                    label={`${me.active_membership.branch_ids.length} branch${
                      me.active_membership.branch_ids.length === 1 ? "" : "es"
                    }`}
                    variant="neutral"
                  />
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {me ? (
              <Link
                href="/account"
                className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-[#F6F6F4]"
              >
                <div className="hidden max-w-[190px] text-right leading-tight sm:block">
                  <p className="truncate text-[13px] font-semibold text-[#14171A]">{userDisplay}</p>
                  <p className="truncate text-[11px] text-[#717680]">{me.user.email}</p>
                </div>
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${palette.avatarBg}`}
                >
                  {initials}
                </div>
              </Link>
            ) : null}
          </div>
        </header>

        <main
          id="main-content"
          className="ed-scrollbar flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-6 sm:px-6 sm:py-7 lg:px-9 lg:py-8 print:overflow-visible print:p-0"
        >
          <div className="mx-auto w-full max-w-[1320px] min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}
