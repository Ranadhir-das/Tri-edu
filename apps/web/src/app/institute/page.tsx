"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface InstituteOverview {
  institute: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    status: string;
  };
  subscription: {
    plan_name: string;
    status: string;
    max_branches: number;
    max_students: number;
    max_staff: number;
  } | null;
  counts: {
    active_branches: number;
    active_members: number | null;
    pending_invitations: number | null;
  };
}

export default function InstituteOverviewPage() {
  const router = useRouter();
  const { me, loading, hasPermission } = useAuth();
  const [data, setData] = useState<InstituteOverview | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number; requestId?: string } | null>(null);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: InstituteOverview }>("/api/v1/institutes/current/");
      setData(res.data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, status: err.status, requestId: err.requestId });
      } else {
        setError({ message: "Failed to load institute workspace." });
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
    if (!loading && me && !me.active_membership) {
      router.replace("/select-membership");
      return;
    }
    if (me?.active_membership) {
      const cat = me.active_membership.role_category;
      if (cat === "TEACHER" || cat === "TEACHING_ASSISTANT") {
        router.replace("/teacher");
        return;
      }
      let active = true;
      void (async () => {
        try {
          const res = await apiRequest<{ data: InstituteOverview }>("/api/v1/institutes/current/");
          if (active) {
            setData(res.data);
            setError(null);
          }
        } catch (err) {
          if (active) {
            if (err instanceof ApiClientError) {
              setError({ message: err.message, status: err.status, requestId: err.requestId });
            } else {
              setError({ message: "Failed to load institute workspace." });
            }
          }
        } finally {
          if (active) setFetching(false);
        }
      })();
      return () => {
        active = false;
      };
    }
  }, [loading, me, router]);

  if (loading || fetching) {
    return (
      <AppShell surface="institute">
        <LoadingSkeleton rows={4} />
      </AppShell>
    );
  }

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/select-membership" />
      </AppShell>
    );
  }

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: data?.institute.name || "Institute" }, { label: "Overview" }]}
        title={data?.institute.name || "Institute Workspace"}
        description="Real tenant operational overview, branch setup, staff directory, and SaaS quota usage."
        action={data ? <StatusBadge label={data.institute.status} /> : null}
      />

      {error ? <ErrorBanner message={error.message} requestId={error.requestId} onRetry={load} /> : null}

      {data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Active Branches</p>
              <p className="mt-2 text-2xl font-semibold text-[#0B1324] tabular-nums">
                {data.counts.active_branches}
                <span className="text-sm font-normal text-[#64748B]">
                  {" "}
                  / {data.subscription?.max_branches ?? "—"}
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Active Members (Scoped)</p>
              <p className="mt-2 text-2xl font-semibold text-[#0B1324] tabular-nums">
                {data.counts.active_members ?? "—"}
              </p>
            </div>
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Pending Invitations</p>
              <p className="mt-2 text-2xl font-semibold text-[#0B1324] tabular-nums">
                {data.counts.pending_invitations ?? "—"}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#0B1324]">SaaS Plan &amp; Quotas</h2>
              {data.subscription ? (
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Assigned Plan</dt>
                    <dd className="font-medium text-[#0B1324]">{data.subscription.plan_name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Student Capacity</dt>
                    <dd className="font-mono tabular-nums">{data.subscription.max_students}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Staff Capacity</dt>
                    <dd className="font-mono tabular-nums">{data.subscription.max_staff}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Timezone / Currency</dt>
                    <dd className="font-mono text-xs">
                      {data.institute.timezone} &middot; {data.institute.currency}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-2 text-sm text-[#64748B]">No active subscription record.</p>
              )}
            </section>

            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#0B1324]">Foundation Operations (Gate E)</h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {hasPermission("tenancy.branch.read") ? (
                  <Link
                    href="/institute/branches"
                    className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
                  >
                    <p className="font-medium text-[#0B1324]">Branches</p>
                    <p className="text-xs text-[#475569]">Configure physical &amp; virtual centers</p>
                  </Link>
                ) : null}
                {hasPermission("tenancy.membership.read") ? (
                  <Link
                    href="/institute/staff"
                    className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
                  >
                    <p className="font-medium text-[#0B1324]">Staff &amp; Invitations</p>
                    <p className="text-xs text-[#475569]">Invite teachers, managers &amp; staff</p>
                  </Link>
                ) : null}
                {hasPermission("tenancy.role.read") ? (
                  <Link
                    href="/institute/roles"
                    className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
                  >
                    <p className="font-medium text-[#0B1324]">Roles &amp; Permissions</p>
                    <p className="text-xs text-[#475569]">10 built-in &amp; least-privilege custom roles</p>
                  </Link>
                ) : null}
                {hasPermission("audit.tenant.read") ? (
                  <Link
                    href="/institute/audit"
                    className="rounded-md border border-[#E2E8F0] p-3 text-sm hover:border-[#0F766E] hover:bg-[#F0FDFA]"
                  >
                    <p className="font-medium text-[#0B1324]">Institute Audit Log</p>
                    <p className="text-xs text-[#475569]">Review &amp; export tenant security events</p>
                  </Link>
                ) : null}
              </div>
              <p className="mt-4 text-xs text-[#64748B]">
                Admissions, courses, batches, attendance, manual fees, and reports activate in Gate F.
              </p>
            </section>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
