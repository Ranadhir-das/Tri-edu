"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Building2,
  ClipboardList,
  CreditCard,
  GitBranch,
  KeyRound,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface OverviewData {
  total_institutes: number;
  active_institutes: number;
  suspended_institutes: number;
  total_branches: number;
  active_plans: number;
  active_support_grants: number;
}

export default function PlatformDashboardPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number; requestId?: string } | null>(null);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: OverviewData }>("/api/v1/platform/overview");
      setOverview(res.data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, status: err.status, requestId: err.requestId });
      } else {
        setError({ message: "Failed to load platform overview." });
      }
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (!loading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.user.is_platform_superadmin) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: OverviewData }>("/api/v1/platform/overview");
        if (active) {
          setOverview(res.data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          if (err instanceof ApiClientError) {
            setError({ message: err.message, status: err.status, requestId: err.requestId });
          } else {
            setError({ message: "Failed to load platform overview." });
          }
        }
      } finally {
        if (active) setFetching(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loading, me, router]);

  if (loading || (me?.user.is_platform_superadmin && fetching)) {
    return (
      <AppShell surface="platform">
        <LoadingSkeleton rows={4} />
      </AppShell>
    );
  }

  if (!me?.user.is_platform_superadmin || error?.status === 403) {
    return (
      <AppShell surface="platform">
        <PermissionDeniedView contextLabel={me?.user.email} returnHref="/select-membership" />
      </AppShell>
    );
  }

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform" }, { label: "Operational Overview" }]}
        title="Platform Operations Overview"
        description="Live SaaS tenant and operational health counters. Private student academic records are isolated from platform operators."
        action={
          <Link
            href="/platform/institutes/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" />
            Onboard Institute
          </Link>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error.message} requestId={error.requestId} onRetry={load} />
        </div>
      ) : null}

      {overview ? (
        <div className="space-y-6">
          {/* Live KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {[
              {
                label: "Total Institutes",
                value: overview.total_institutes,
                sub: `${overview.active_institutes} active tenants`,
                icon: Building2,
                tone: "bg-[#F0FDFA] text-[#0F766E] border-[#CCFBF1]",
              },
              {
                label: "Suspended Institutes",
                value: overview.suspended_institutes,
                sub: "Access blocked immediately",
                icon: ShieldAlert,
                tone:
                  overview.suspended_institutes > 0
                    ? "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
                    : "bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]",
              },
              {
                label: "Provisioned Branches",
                value: overview.total_branches,
                sub: "Across all active tenants",
                icon: GitBranch,
                tone: "bg-[#EFF6FF] text-[#1E3A8A] border-[#BFDBFE]",
              },
              {
                label: "Active SaaS Plans",
                value: overview.active_plans,
                sub: "Manual quota templates",
                icon: CreditCard,
                tone: "bg-[#F8FAFC] text-[#334155] border-[#E2E8F0]",
              },
              {
                label: "Active Support Grants",
                value: overview.active_support_grants,
                sub: "Time-limited ≤4h read-only",
                icon: KeyRound,
                tone:
                  overview.active_support_grants > 0
                    ? "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
                    : "bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">{item.label}</p>
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.tone}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-2xl font-semibold tracking-tight text-[#0B1324] tabular-nums">{item.value}</p>
                    <p className="mt-1 text-xs text-[#64748B]">{item.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Operational Workflows Panel */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0B1324]">Quick Operational Workflows</h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Tenant lifecycle, manual plan subscriptions, audited support windows, and health diagnostics.
                </p>
              </div>
              <Link
                href="/platform/health"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#334155] transition-colors hover:border-[#0F766E] hover:text-[#0F766E]"
              >
                <Activity className="h-3.5 w-3.5" />
                System Health
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  href: "/platform/institutes",
                  title: "Institute Directory",
                  desc: "Search, inspect quotas, activate or suspend tenants",
                  icon: Building2,
                },
                {
                  href: "/platform/plans",
                  title: "SaaS Plans & Quotas",
                  desc: "Manage manual branch, student, and staff plan tiers",
                  icon: CreditCard,
                },
                {
                  href: "/platform/support-grants",
                  title: "Audited Support Access",
                  desc: "Issue ticket-linked, revocable read-only grants",
                  icon: KeyRound,
                },
                {
                  href: "/platform/audit",
                  title: "Platform Audit Trail",
                  desc: "Inspect immutable tenant provisioning & security events",
                  icon: ClipboardList,
                },
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link
                    key={tile.href}
                    href={tile.href}
                    className="group flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4 transition-all hover:border-[#0F766E] hover:bg-[#F0FDFA]/50"
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] transition-colors group-hover:border-[#99F6E4] group-hover:text-[#0F766E]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <ArrowRight className="h-4 w-4 text-[#94A3B8] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F766E]" />
                      </div>
                      <p className="text-sm font-semibold text-[#0B1324]">{tile.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">{tile.desc}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
