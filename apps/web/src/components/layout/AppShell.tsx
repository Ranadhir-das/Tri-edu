"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeftRight,
  Building2,
  ClipboardList,
  CreditCard,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCircle,
  Users,
  X,
  BookOpen,
  CalendarClock,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  futureGate?: string;
}

export function AppShell({
  surface,
  children,
}: {
  surface: "platform" | "institute" | "teacher";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, logout, hasPermission } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems: NavItem[] = (() => {
    if (surface === "platform") {
      return [
        { label: "Overview", href: "/platform", icon: LayoutDashboard },
        { label: "Institutes", href: "/platform/institutes", icon: Building2 },
        { label: "SaaS Plans", href: "/platform/plans", icon: CreditCard },
        { label: "Support Grants", href: "/platform/support-grants", icon: KeyRound },
        { label: "Platform Audit", href: "/platform/audit", icon: ClipboardList },
        { label: "System Health", href: "/platform/health", icon: Activity },
      ];
    }
    if (surface === "teacher") {
      return [
        { label: "Dashboard", href: "/teacher", icon: LayoutDashboard },
        { label: "Timetable & Sessions", href: "/teacher#gate-f", icon: CalendarClock, futureGate: "Gate F" },
        { label: "Resources & Tasks", href: "/teacher#gate-g", icon: BookOpen, futureGate: "Gate G" },
        { label: "Account & MFA", href: "/account", icon: UserCircle },
      ];
    }
    // Institute workspace — strictly filtered by active server-side permissions
    const items: NavItem[] = [{ label: "Overview", href: "/institute", icon: LayoutDashboard }];
    if (hasPermission("tenancy.branch.read")) {
      items.push({ label: "Branches", href: "/institute/branches", icon: GitBranch });
    }
    if (hasPermission("tenancy.membership.read")) {
      items.push({ label: "Staff & Directory", href: "/institute/staff", icon: Users });
    }
    if (hasPermission("tenancy.role.read")) {
      items.push({ label: "Roles & Access", href: "/institute/roles", icon: ShieldCheck });
    }
    if (hasPermission("tenancy.institute.manage")) {
      items.push({ label: "Settings", href: "/institute/settings", icon: Settings });
    }
    if (hasPermission("audit.tenant.read")) {
      items.push({ label: "Audit Log", href: "/institute/audit", icon: ClipboardList });
    }
    return items;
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
              {surface === "platform" ? "SaaS Operations" : surface === "teacher" ? "Faculty Panel" : "Institute ERP"}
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

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/platform" || item.href === "/institute" || item.href === "/teacher"
              ? pathname === item.href
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href + item.label}
              href={item.href}
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors ${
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
      </nav>

      <div className="border-t border-slate-800 p-3 space-y-1.5">
        <Link
          href="/select-membership"
          className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#1E293B] hover:text-white"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Switch Workspace / Role
        </Link>
        <Link
          href="/account"
          className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#1E293B] hover:text-white"
        >
          <UserCircle className="h-3.5 w-3.5" />
          Account, MFA & Sessions
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-rose-300 hover:bg-[#1E293B] hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FA]">
      {/* Desktop sidebar */}
      <aside className="hidden w-62 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-64">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#0B1324]/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      ) : null}

      {/* Main working area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md border border-[#CBD5E1] p-1.5 text-[#334155] hover:bg-[#F1F5F9] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#0B1324]">{contextHeading}</span>
              <StatusBadge label={roleBadge} variant="info" />
              {surface !== "platform" && me?.active_membership && !me.active_membership.all_branches_access ? (
                <StatusBadge
                  label={`${me.active_membership.branch_ids.length} Branch Scoped`}
                  variant="neutral"
                />
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3 text-sm">
            {me?.user ? (
              <div className="hidden text-right sm:block">
                <p className="text-xs font-medium text-[#0B1324]">{me.user.full_name}</p>
                <p className="text-[11px] text-[#64748B]">{me.user.email}</p>
              </div>
            ) : null}
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
