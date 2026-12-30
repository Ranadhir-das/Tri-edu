"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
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
        title="Platform Operations Overview"
        description="Tenant provisioning, subscription quotas, and audited support access across Tri - Edu."
        action={
          <Link
            href="/platform/institutes/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-[#FAF8F3] transition-colors hover:bg-[#1E40AF]"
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
          {/* Editorial Horizontal Ledger Strip (Zero Boxy Icon Cards) */}
          <section
            aria-label="Platform key metrics"
            className="grid grid-cols-2 divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0 lg:divide-x"
          >
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Total Institutes</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
                {overview.total_institutes}
              </p>
              <p className="mt-1 text-xs text-[#1D4ED8]">{overview.active_institutes} active</p>
            </div>
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Suspended</p>
              <p
                className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                  overview.suspended_institutes > 0 ? "text-[#9B2226]" : "text-[#111827]"
                }`}
              >
                {overview.suspended_institutes}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">Immediate session lock</p>
            </div>
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Branches</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
                {overview.total_branches}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">Across all institutes</p>
            </div>
            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">SaaS Plans</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
                {overview.active_plans}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">Quota tiers configured</p>
            </div>
            <div className="col-span-2 p-5 sm:col-span-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Support Grants</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
                {overview.active_support_grants}
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">Read-only · ≤4h window</p>
            </div>
          </section>

          {/* Two-Column Live Tenant Ledger + Operations Index */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">Provisioned Coaching Institutes</h2>
                  <p className="text-xs text-[#6B7280]">Recent tenant workspaces isolated in PostgreSQL.</p>
                </div>
                <Link
                  href="/platform/institutes"
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  View all directory →
                </Link>
              </div>
              <div className="ed-scrollbar overflow-x-auto">
                <table className="min-w-full divide-y divide-[#ECE8DF] text-left text-sm">
                  <thead className="bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    <tr>
                      <th className="px-5 py-3">Institute</th>
                      <th className="px-4 py-3">Slug</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8DF]">
                    {institutes.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-8 text-center text-xs text-[#6B7280]">
                          No institutes provisioned yet.
                        </td>
                      </tr>
                    ) : (
                      institutes.map((inst) => (
                        <tr key={inst.id} className="transition-colors hover:bg-[#F9FAFB]">
                          <td className="px-5 py-3.5 font-medium text-[#111827]">{inst.name}</td>
                          <td className="px-4 py-3.5 font-mono text-xs text-[#4B5563]">{inst.slug}</td>
                          <td className="px-4 py-3.5">
                            <StatusBadge label={inst.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Link
                              href={`/platform/institutes/${inst.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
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

            <aside className="rounded-xl border border-[#E5E7EB] bg-white lg:col-span-4">
              <div className="border-b border-[#E5E7EB] px-5 py-4">
                <h2 className="text-sm font-semibold text-[#111827]">Operations Console</h2>
                <p className="text-xs text-[#6B7280]">Governance &amp; platform controls</p>
              </div>
              <div className="divide-y divide-[#ECE8DF]">
                {[
                  {
                    href: "/platform/institutes",
                    label: "Institute Directory",
                    hint: "Inspect quotas, suspend or reactivate tenants",
                  },
                  {
                    href: "/platform/plans",
                    label: "SaaS Plans & Quotas",
                    hint: "Branch, student, and staff plan limits",
                  },
                  {
                    href: "/platform/support-grants",
                    label: "Audited Support Access",
                    hint: "Issue ticket-bound read-only windows",
                  },
                  {
                    href: "/platform/audit",
                    label: "Platform Audit Log",
                    hint: "Immutable provisioning & security history",
                  },
                  {
                    href: "/platform/health",
                    label: "System Health",
                    hint: "Database RLS, cache, storage & scanner state",
                  },
                ].map((row) => (
                  <Link
                    key={row.href}
                    href={row.href}
                    className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#F9FAFB]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111827] group-hover:text-[#1D4ED8]">{row.label}</p>
                      <p className="mt-0.5 text-xs text-[#6B7280]">{row.hint}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-colors group-hover:text-[#1D4ED8]" />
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
