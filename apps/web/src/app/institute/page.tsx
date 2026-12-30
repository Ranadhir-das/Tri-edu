"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  GitBranch,
  GraduationCap,
  IndianRupee,
  Mail,
  UserPlus,
  Users,
  Video,
} from "lucide-react";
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

  const workflowCards: Array<{
    href: string;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    {
      href: "/institute/admissions",
      title: "Admissions & Enquiries",
      desc: "Pipeline, conversion & follow-ups",
      icon: UserPlus,
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/students",
      title: "Student Directory & Import",
      desc: "Profiles, guardians & CSV batch import",
      icon: GraduationCap,
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/timetable",
      title: "Timetable & Class Sessions",
      desc: "Conflict-safe schedules & substitutes",
      icon: CalendarClock,
      visible: hasPermission("academics.read"),
    },
    {
      href: "/institute/attendance",
      title: "Classroom Attendance",
      desc: "Registers, rotating QR & corrections",
      icon: ClipboardCheck,
      visible: hasPermission("attendance.manage"),
    },
    {
      href: "/institute/learning",
      title: "Learning & Assessments",
      desc: "Study notes, homework, exams & results",
      icon: BookOpen,
      visible: hasPermission("lms.content.manage") || hasPermission("assessments.manage"),
    },
    {
      href: "/institute/live-classes",
      title: "Live Classrooms",
      desc: "ONLINE/HYBRID hosting & reconciliation",
      icon: Video,
      visible: hasPermission("live.session.host") || hasPermission("academics.manage"),
    },
    {
      href: "/institute/fees",
      title: "Manual Fees & Ledger",
      desc: "Plans, payments, receipts & reversals",
      icon: IndianRupee,
      visible: hasPermission("finance.read") || hasPermission("finance.manage"),
    },
    {
      href: "/institute/reports",
      title: "Operational Reports",
      desc: "Enrollment, attendance, dues & CSV",
      icon: BarChart3,
      visible: hasPermission("reports.read"),
    },
  ].filter((c) => c.visible);

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: data?.institute.name || "Institute" }, { label: "Overview" }]}
        title={data?.institute.name || "Institute Workspace"}
        description={`Live ${me?.active_membership?.role_name || "operational"} overview — real PostgreSQL records scoped to your verified authority.`}
        action={data ? <StatusBadge label={data.institute.status} /> : null}
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error.message} requestId={error.requestId} />
        </div>
      ) : null}

      {data ? (
        <div className="space-y-6">
          {/* Primary KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Active Branches</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]">
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0B1324]">
                  {data.counts.active_branches}
                  {data.subscription ? (
                    <span className="ml-1.5 text-sm font-normal text-[#64748B]">/ {data.subscription.max_branches}</span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">Provisioned branch quota</p>
              </div>
            </div>

            {enrollment ? (
              <>
                <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Active Students</p>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]">
                      <GraduationCap className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0B1324]">
                      {enrollment.summary.active_students}
                      {data.subscription ? (
                        <span className="ml-1.5 text-sm font-normal text-[#64748B]">
                          / {data.subscription.max_students}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {enrollment.summary.total_students} total registered profiles
                    </p>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Admissions Pipeline</p>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0B1324]">
                      {enrollment.summary.total_enquiries}
                      <span className="ml-2 text-xs font-semibold text-[#0F766E]">
                        {enrollment.summary.enquiry_conversion_pct}% conv.
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {enrollment.summary.converted_enquiries} converted enquiries
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Active Members (Scoped)</p>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                    <Users className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0B1324]">
                    {data.counts.active_members ?? "—"}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">Authorized institute staff &amp; users</p>
                </div>
              </div>
            )}

            {finance ? (
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Collections ({finance.currency})
                  </p>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]">
                    <IndianRupee className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0F766E]">
                    {finance.total_recorded_collections}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-[#64748B]">
                    Outstanding: {finance.currency} {finance.outstanding_dues}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Pending Invitations</p>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-semibold tracking-tight tabular-nums text-[#0B1324]">
                    {data.counts.pending_invitations ?? "—"}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">Awaiting account acceptance</p>
                </div>
              </div>
            )}
          </div>

          {/* Main Operational Panels */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-7">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-[#0B1324]">
                  {roleCategory === "ACCOUNTANT"
                    ? "Finance Desk Workflows"
                    : roleCategory === "RECEPTIONIST"
                      ? "Front Desk & Admissions Workflows"
                      : "Coaching ERP Operations"}
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Authorized operational modules available for your active membership.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {workflowCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <Link
                      key={card.href}
                      href={card.href}
                      className="group flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-3.5 transition-all hover:border-[#0F766E] hover:bg-[#F0FDFA]/50"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#334155] transition-colors group-hover:border-[#99F6E4] group-hover:text-[#0F766E]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold leading-snug text-[#0B1324]">{card.title}</p>
                          <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#94A3B8] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0F766E]" />
                        </div>
                        <p className="mt-0.5 text-xs text-[#64748B]">{card.desc}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0B1324]">Institute Plan &amp; Batch Utilization</h2>
                  <p className="mt-0.5 text-xs text-[#64748B]">SaaS quota limits and live batch seat occupancy.</p>
                </div>
                {data.subscription ? <StatusBadge label={data.subscription.status} /> : null}
              </div>

              {data.subscription ? (
                <dl className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#475569]">Assigned SaaS Plan</dt>
                    <dd className="font-semibold text-[#0B1324]">{data.subscription.plan_name}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#475569]">Staff Quota</dt>
                    <dd className="font-mono text-[#0B1324]">
                      {data.counts.active_members ?? "—"} / {data.subscription.max_staff}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#475569]">Timezone / Currency</dt>
                    <dd className="font-mono text-[#334155]">
                      {data.institute.timezone} · {data.institute.currency}
                    </dd>
                  </div>
                </dl>
              ) : null}

              <div className="mt-4">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Batch Seat Utilization
                </p>
                {enrollment && enrollment.batch_utilization.length > 0 ? (
                  <div className="space-y-3">
                    {enrollment.batch_utilization.slice(0, 5).map((b) => (
                      <div key={b.batch_name}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-[#0B1324]">{b.batch_name}</span>
                          <span className="shrink-0 tabular-nums text-[#475569]">
                            {b.active_enrollments} / {b.capacity} ({b.utilization_pct}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="h-2 rounded-full bg-[#0F766E] transition-all"
                            style={{ width: `${Math.min(100, b.utilization_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-xs text-[#64748B]">
                    Configure academic years, courses, and batches under Academics to track seat utilization.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
