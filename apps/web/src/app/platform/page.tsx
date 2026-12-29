"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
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
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" />
            Onboard Institute
          </Link>
        }
      />

      {error ? <ErrorBanner message={error.message} requestId={error.requestId} onRetry={load} /> : null}

      {overview ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Total Institutes", value: overview.total_institutes, sub: `${overview.active_institutes} active` },
              { label: "Suspended Institutes", value: overview.suspended_institutes, sub: "Access blocked immediately" },
              { label: "Total Provisioned Branches", value: overview.total_branches, sub: "Across all active tenants" },
              { label: "Active SaaS Plans", value: overview.active_plans, sub: "Manual quota templates" },
              {
                label: "Active Support Grants",
                value: overview.active_support_grants,
                sub: "Time-limited <=4h read-only",
              },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">{item.label}</p>
                <p className="mt-2 text-2xl font-semibold text-[#0B1324] tabular-nums">{item.value}</p>
                <p className="mt-1 text-xs text-[#475569]">{item.sub}</p>
              </div>
            ))}
          </div>

          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#0B1324]">Quick Operational Workflows</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Link
                href="/platform/institutes"
                className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
              >
                <p className="font-medium text-[#0B1324]">Institute Directory</p>
                <p className="mt-0.5 text-xs text-[#475569]">Search, inspect quotas, activate or suspend tenants</p>
              </Link>
              <Link
                href="/platform/support-grants"
                className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
              >
                <p className="font-medium text-[#0B1324]">Audited Support Access</p>
                <p className="mt-0.5 text-xs text-[#475569]">Issue ticket-linked, revocable read-only grants</p>
              </Link>
              <Link
                href="/platform/audit"
                className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
              >
                <p className="font-medium text-[#0B1324]">Platform Audit Trail</p>
                <p className="mt-0.5 text-xs text-[#475569]">Inspect immutable tenant provisioning &amp; security events</p>
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
