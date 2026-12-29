"use client";

import React, { useEffect, useState } from "react";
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

interface EnrollmentSummary {
  summary: {
    total_students: number;
    active_students: number;
    total_enquiries: number;
    converted_enquiries: number;
    enquiry_conversion_pct: number;
  };
  batch_utilization: Array<{ batch_name: string; active_enrollments: number; capacity: number; utilization_pct: number }>;
}

interface FinanceOverview {
  currency: string;
  total_payable_fees: string;
  total_recorded_collections: string;
  outstanding_dues: string;
  overdue_installment_count: number;
}

export default function InstituteOverviewPage() {
  const router = useRouter();
  const { me, loading, hasPermission } = useAuth();
  const [data, setData] = useState<InstituteOverview | null>(null);
  const [enrollment, setEnrollment] = useState<EnrollmentSummary | null>(null);
  const [finance, setFinance] = useState<FinanceOverview | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number; requestId?: string } | null>(null);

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
          const baseRes = await apiRequest<{ data: InstituteOverview }>("/api/v1/institutes/current");
          if (!active) return;
          setData(baseRes.data);
          setError(null);

          const perms = new Set(me.active_membership?.permissions ?? []);
          const extras: Array<Promise<void>> = [];
          if (perms.has("reports.read")) {
            extras.push(
              apiRequest<{ data: EnrollmentSummary }>("/api/v1/institutes/current/reports/enrollment")
                .then((r) => {
                  if (active) setEnrollment(r.data);
                })
                .catch(() => {}),
            );
          }
          if (perms.has("finance.read") || perms.has("finance.manage")) {
            extras.push(
              apiRequest<{ data: FinanceOverview }>("/api/v1/institutes/current/finance/overview")
                .then((r) => {
                  if (active) setFinance(r.data);
                })
                .catch(() => {}),
            );
          }
          await Promise.all(extras);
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

  const roleCategory = me?.active_membership?.role_category || "";

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: data?.institute.name || "Institute" }, { label: "Overview" }]}
        title={data?.institute.name || "Institute Workspace"}
        description={`Live ${me?.active_membership?.role_name || "operational"} overview — real PostgreSQL records scoped to your verified authority.`}
        action={data ? <StatusBadge label={data.institute.status} /> : null}
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} requestId={error.requestId} />
        </div>
      ) : null}

      {data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Active Branches</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0B1324]">
                {data.counts.active_branches}
                {data.subscription ? (
                  <span className="ml-1 text-sm font-normal text-[#64748B]">/ {data.subscription.max_branches}</span>
                ) : null}
              </p>
            </div>

            {enrollment ? (
              <>
                <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Active Students</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0B1324]">
                    {enrollment.summary.active_students}
                    {data.subscription ? (
                      <span className="ml-1 text-sm font-normal text-[#64748B]">
                        / {data.subscription.max_students}
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Admissions Pipeline</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0B1324]">
                    {enrollment.summary.total_enquiries}
                    <span className="ml-1.5 text-xs font-medium text-[#0F766E]">
                      ({enrollment.summary.enquiry_conversion_pct}% conv.)
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Active Members (Scoped)</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0B1324]">
                  {data.counts.active_members ?? "—"}
                </p>
              </div>
            )}

            {finance ? (
              <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">
                  Collections ({finance.currency})
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0F766E]">
                  {finance.total_recorded_collections}
                </p>
                <p className="mt-0.5 text-xs tabular-nums text-[#64748B]">
                  Outstanding: {finance.currency} {finance.outstanding_dues}
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-[#64748B]">Pending Invitations</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0B1324]">
                  {data.counts.pending_invitations ?? "—"}
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#0B1324]">
                {roleCategory === "ACCOUNTANT"
                  ? "Finance Desk Workflows"
                  : roleCategory === "RECEPTIONIST"
                    ? "Front Desk & Admissions Workflows"
                    : "Coaching ERP Operations"}
              </h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {hasPermission("admissions.read") || hasPermission("admissions.manage") ? (
                  <Link
                    href="/institute/admissions"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Admissions &amp; Enquiries</p>
                    <p className="text-xs text-[#64748B]">Pipeline, conversion &amp; follow-ups</p>
                  </Link>
                ) : null}
                {hasPermission("admissions.read") || hasPermission("admissions.manage") ? (
                  <Link
                    href="/institute/students"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Student Directory &amp; Import</p>
                    <p className="text-xs text-[#64748B]">Profiles, guardians &amp; CSV batch import</p>
                  </Link>
                ) : null}
                {hasPermission("academics.read") ? (
                  <Link
                    href="/institute/timetable"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Timetable &amp; Class Sessions</p>
                    <p className="text-xs text-[#64748B]">Conflict-safe schedules &amp; substitutes</p>
                  </Link>
                ) : null}
                {hasPermission("attendance.manage") ? (
                  <Link
                    href="/institute/attendance"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Classroom Attendance</p>
                    <p className="text-xs text-[#64748B]">Registers, rotating QR &amp; corrections</p>
                  </Link>
                ) : null}
                {hasPermission("finance.read") || hasPermission("finance.manage") ? (
                  <Link
                    href="/institute/fees"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Manual Fees &amp; Ledger</p>
                    <p className="text-xs text-[#64748B]">Plans, payments, receipts &amp; reversals</p>
                  </Link>
                ) : null}
                {hasPermission("reports.read") ? (
                  <Link
                    href="/institute/reports"
                    className="rounded-md border border-[#CBD5E1] p-3 hover:border-[#0F766E]"
                  >
                    <p className="text-sm font-medium text-[#0B1324]">Operational Reports</p>
                    <p className="text-xs text-[#64748B]">Enrollment, attendance, dues &amp; CSV</p>
                  </Link>
                ) : null}
              </div>
            </section>

            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5">
              <h2 className="text-sm font-semibold text-[#0B1324]">Institute Plan &amp; Batch Utilization</h2>
              {data.subscription ? (
                <dl className="mt-3 space-y-2 text-sm border-b border-[#E2E8F0] pb-3">
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Assigned SaaS Plan</dt>
                    <dd className="font-medium text-[#0B1324]">{data.subscription.plan_name}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Timezone / Currency</dt>
                    <dd className="font-mono text-xs text-[#334155]">
                      {data.institute.timezone} · {data.institute.currency}
                    </dd>
                  </div>
                </dl>
              ) : null}
              {enrollment && enrollment.batch_utilization.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {enrollment.batch_utilization.slice(0, 4).map((b) => (
                    <div key={b.batch_name}>
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#0B1324]">{b.batch_name}</span>
                        <span className="tabular-nums text-[#475569]">
                          {b.active_enrollments} / {b.capacity} ({b.utilization_pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded bg-[#E2E8F0]">
                        <div
                          className="h-1.5 rounded bg-[#0F766E]"
                          style={{ width: `${Math.min(100, b.utilization_pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#64748B]">
                  Configure academic years, courses, and batches under Academics to track seat utilization.
                </p>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
