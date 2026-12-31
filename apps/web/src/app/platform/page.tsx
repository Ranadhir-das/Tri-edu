"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { cleanDisplayName } from "@/lib/formatters";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface OverviewData {
  total_institutes: number;
  active_institutes: number;
  suspended_institutes: number;
  total_branches: number;
  active_plans: number;
  active_support_grants: number;
}

interface InstituteRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  branch_count?: number;
  created_at: string;
}

export default function PlatformDashboardPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [institutes, setInstitutes] = useState<InstituteRow[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number; requestId?: string } | null>(null);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const [ovRes, instRes] = await Promise.all([
        apiRequest<{ data: OverviewData }>("/api/v1/platform/overview"),
        apiRequest<PaginatedResponse<InstituteRow>>("/api/v1/platform/institutes?page_size=8").catch(() => ({
          data: [] as InstituteRow[],
        })),
      ]);
      setOverview(ovRes.data);
      setInstitutes(instRes.data);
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
        const [ovRes, instRes] = await Promise.all([
          apiRequest<{ data: OverviewData }>("/api/v1/platform/overview"),
          apiRequest<PaginatedResponse<InstituteRow>>("/api/v1/platform/institutes?page_size=8").catch(() => ({
            data: [] as InstituteRow[],
          })),
        ]);
        if (active) {
          setOverview(ovRes.data);
          setInstitutes(instRes.data);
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
        breadcrumbs={[{ label: "Platform" }, { label: "Overview" }]}
        title="Platform Operations"
        description="Institute provisioning, SaaS subscription quotas, and audited support access."
        action={
          <Link
            href="/platform/institutes/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#181B20] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2C313A]"
          >
            <Plus className="h-4 w-4" />
            Onboard Institute
          </Link>
        }
      />

      {error ? (
        <div className="mb-6">
          <ErrorBanner message={error.message} requestId={error.requestId} onRetry={load} />
        </div>
      ) : null}

      {overview ? (
        <div className="space-y-7">
          <section
            aria-label="Platform key metrics"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
          >
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <p className="text-[12.5px] font-medium text-[#717680]">Total Institutes</p>
              <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
                {overview.total_institutes}
              </p>
              <p className="mt-2 text-xs font-medium text-[#15803D]">{overview.active_institutes} active</p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <p className="text-[12.5px] font-medium text-[#717680]">Suspended</p>
              <p
                className={`mt-2 font-mono text-[26px] font-bold leading-none tabular-nums ${
                  overview.suspended_institutes > 0 ? "text-[#B91C1C]" : "text-[#14171A]"
                }`}
              >
                {overview.suspended_institutes}
              </p>
              <p className="mt-2 text-xs text-[#525866]">Sessions locked</p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <p className="text-[12.5px] font-medium text-[#717680]">Branches</p>
              <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
                {overview.total_branches}
              </p>
              <p className="mt-2 text-xs text-[#525866]">Across all tenants</p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <p className="text-[12.5px] font-medium text-[#717680]">SaaS Plans</p>
              <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
                {overview.active_plans}
              </p>
              <p className="mt-2 text-xs text-[#525866]">Quota tiers</p>
            </div>
            <div className="col-span-2 rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)] sm:col-span-1">
              <p className="text-[12.5px] font-medium text-[#717680]">Support Grants</p>
              <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
                {overview.active_support_grants}
              </p>
              <p className="mt-2 text-xs text-[#525866]">Read-only ≤4h</p>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
            <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFED] px-6 py-4">
                <div>
                  <h2 className="text-[15px] font-bold text-[#14171A]">Coaching Institutes</h2>
                  <p className="text-xs text-[#717680]">Tenant workspaces isolated by PostgreSQL RLS</p>
                </div>
                <Link
                  href="/platform/institutes"
                  className="text-[13px] font-semibold text-[#1B439B] hover:underline"
                >
                  View directory →
                </Link>
              </div>
              <div className="ed-scrollbar overflow-x-auto">
                <table className="min-w-full divide-y divide-[#F1F1ED] text-left text-sm">
                  <thead className="bg-[#FBFAF8] text-[11.5px] font-semibold text-[#717680]">
                    <tr>
                      <th className="px-6 py-3.5">Institute</th>
                      <th className="px-4 py-3.5">Slug</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-6 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1ED]">
                    {institutes.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-10 text-center text-[13px] text-[#717680]">
                          No institutes provisioned yet.
                        </td>
                      </tr>
                    ) : (
                      institutes.map((inst) => (
                        <tr key={inst.id} className="transition-colors hover:bg-[#FBFAF8]">
                          <td className="px-6 py-3.5 font-semibold text-[#14171A]">
                            {cleanDisplayName(inst.name, inst.name)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[#525866]">{inst.slug}</td>
                          <td className="px-4 py-3.5">
                            <StatusBadge label={inst.status} />
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <Link
                              href={`/platform/institutes/${inst.id}`}
                              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#1B439B] hover:underline"
                            >
                              Manage
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <aside className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] lg:col-span-4">
              <div className="border-b border-[#EFEFED] px-5 py-4">
                <h2 className="text-[15px] font-bold text-[#14171A]">Governance</h2>
                <p className="text-xs text-[#717680]">Platform administration tools</p>
              </div>
              <div className="divide-y divide-[#F1F1ED]">
                {[
                  {
                    href: "/platform/institutes",
                    label: "Institute Directory",
                    hint: "Quotas, suspension, and activation",
                  },
                  {
                    href: "/platform/plans",
                    label: "SaaS Plans & Limits",
                    hint: "Branch, student, and staff tiers",
                  },
                  {
                    href: "/platform/support-grants",
                    label: "Support Access Grants",
                    hint: "Time-limited read-only windows",
                  },
                  {
                    href: "/platform/audit",
                    label: "Platform Audit Log",
                    hint: "Immutable provisioning & security trail",
                  },
                  {
                    href: "/platform/health",
                    label: "System Health",
                    hint: "Database RLS, storage, scanner & LiveKit",
                  },
                ].map((row) => (
                  <Link
                    key={row.href}
                    href={row.href}
                    className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#FBFAF8]"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#14171A] group-hover:text-[#1B439B]">
                        {row.label}
                      </p>
                      <p className="mt-0.5 text-xs text-[#717680]">{row.hint}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1B439B]" />
                  </Link>
                ))}
              </div>
            </aside>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
