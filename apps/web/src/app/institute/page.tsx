"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Radio } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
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
  batch_utilization: Array<{
    batch_name: string;
    active_enrollments: number;
    capacity: number;
    utilization_pct: number;
  }>;
}

interface FinanceOverview {
  currency: string;
  total_payable_fees: string;
  total_recorded_collections: string;
  outstanding_dues: string;
  overdue_installment_count: number;
}

interface SessionBrief {
  id: string;
  subject_name: string;
  batch_name: string;
  teacher_name?: string;
  classroom_name: string | null;
  teaching_mode: string;
  scheduled_start_at: string;
  status: string;
}

export default function InstituteOverviewPage() {
  const router = useRouter();
  const { me, loading, hasPermission } = useAuth();
  const [data, setData] = useState<InstituteOverview | null>(null);
  const [enrollment, setEnrollment] = useState<EnrollmentSummary | null>(null);
  const [finance, setFinance] = useState<FinanceOverview | null>(null);
  const [sessions, setSessions] = useState<SessionBrief[]>([]);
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
          if (perms.has("academics.read")) {
            extras.push(
              apiRequest<PaginatedResponse<SessionBrief>>(
                "/api/v1/institutes/current/academics/sessions?page_size=6",
              )
                .then((r) => {
                  if (active) setSessions(r.data);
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

  const quickLinks = [
    {
      href: "/institute/admissions",
      label: "Admissions & Enquiries",
      hint: "Lead pipeline & student onboarding",
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/students",
      label: "Student Directory & Import",
      hint: "Profiles, guardians & bulk CSV",
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/timetable",
      label: "Timetable & Class Sessions",
      hint: "Conflict-safe weekly schedules",
      visible: hasPermission("academics.read"),
    },
    {
      href: "/institute/live-classes",
      label: "Live Interactive Classrooms",
      hint: "Host ONLINE/HYBRID video sessions",
      visible: hasPermission("live.session.host") || hasPermission("academics.manage"),
    },
    {
      href: "/institute/attendance",
      label: "Classroom Attendance",
      hint: "Registers, rotating QR & reviews",
      visible: hasPermission("attendance.manage"),
    },
    {
      href: "/institute/learning",
      label: "Learning & Assessments",
      hint: "Study notes, homework, exams & results",
      visible: hasPermission("lms.content.manage") || hasPermission("assessments.manage"),
    },
    {
      href: "/institute/fees",
      label: "Manual Fees & Ledger",
      hint: "Plans, receipts & audited reversals",
      visible: hasPermission("finance.read") || hasPermission("finance.manage"),
    },
    {
      href: "/institute/reports",
      label: "Operational Reports",
      hint: "Attendance, enrollment, dues & CSV",
      visible: hasPermission("reports.read"),
    },
  ].filter((item) => item.visible);

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: data?.institute.name || "Institute" }, { label: "Overview" }]}
        title={data?.institute.name || "Institute Workspace"}
        description={`${me?.active_membership?.role_name || "Institute"} desk — live enrollment, schedule, and financial summary.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {data ? <StatusBadge label={data.institute.status} /> : null}
            {hasPermission("live.session.host") || hasPermission("academics.manage") ? (
              <Link
                href="/institute/live-classes"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-[#FAF8F3] transition-colors hover:bg-[#143326]"
              >
                <Radio className="h-3.5 w-3.5" />
                Live Classrooms
              </Link>
            ) : null}
          </div>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error.message} requestId={error.requestId} />
        </div>
      ) : null}

      {data ? (
        <div className="space-y-6">
          {/* Cohesive Horizontal Metric Ledger Strip */}
          <section
            aria-label="Institute operational ledger"
            className="grid grid-cols-1 divide-y divide-[#E6E2D8] overflow-hidden rounded-xl border border-[#E6E2D8] bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
          >
            <div className="border-b border-[#E6E2D8] p-5 sm:border-r lg:border-b-0 lg:border-r-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">Active Branches</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#171918] tabular-nums">
                {data.counts.active_branches}
                {data.subscription ? (
                  <span className="ml-1.5 text-sm font-normal text-[#78716C]">/ {data.subscription.max_branches}</span>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-[#78716C]">{data.subscription?.plan_name || "Active tenant"}</p>
            </div>

            {enrollment ? (
              <>
                <div className="border-b border-[#E6E2D8] p-5 lg:border-b-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">Active Students</p>
                  <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#171918] tabular-nums">
                    {enrollment.summary.active_students}
                    {data.subscription ? (
                      <span className="ml-1.5 text-sm font-normal text-[#78716C]">
                        / {data.subscription.max_students}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">{enrollment.summary.total_students} total registered</p>
                </div>

                <div className="border-b border-[#E6E2D8] p-5 sm:border-r sm:border-b-0 lg:border-r-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                    Admissions Pipeline
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#171918] tabular-nums">
                    {enrollment.summary.total_enquiries}
                    <span className="ml-2 font-sans text-xs font-semibold text-[#1B4332]">
                      {enrollment.summary.enquiry_conversion_pct}% conv.
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {enrollment.summary.converted_enquiries} converted enquiries
                  </p>
                </div>
              </>
            ) : (
              <div className="border-b border-[#E6E2D8] p-5 lg:border-b-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Active Staff &amp; Members
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#171918] tabular-nums">
                  {data.counts.active_members ?? "—"}
                </p>
                <p className="mt-1 text-xs text-[#78716C]">Authorized memberships</p>
              </div>
            )}

            {finance ? (
              <div className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Collections ({finance.currency})
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#1B4332] tabular-nums">
                  {finance.total_recorded_collections}
                </p>
                <p className="mt-1 text-xs tabular-nums text-[#9A4D10]">
                  Outstanding: {finance.currency} {finance.outstanding_dues}
                </p>
              </div>
            ) : (
              <div className="p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Pending Invitations
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#171918] tabular-nums">
                  {data.counts.pending_invitations ?? "—"}
                </p>
                <p className="mt-1 text-xs text-[#78716C]">Awaiting account setup</p>
              </div>
            )}
          </section>

          {/* Main Operational Workspace: Live Schedule + Capacity vs Command Rail */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              {/* Live & Upcoming Class Sessions */}
              <section className="overflow-hidden rounded-xl border border-[#E6E2D8] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E2D8] px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold text-[#171918]">Class Schedule &amp; Active Sessions</h2>
                    <p className="text-xs text-[#78716C]">Scheduled physical, online, and hybrid classes</p>
                  </div>
                  {hasPermission("academics.read") ? (
                    <Link href="/institute/timetable" className="text-xs font-semibold text-[#1B4332] hover:underline">
                      Open Timetable →
                    </Link>
                  ) : null}
                </div>
                {sessions.length === 0 ? (
                  <p className="px-5 py-8 text-xs text-[#78716C]">
                    No class sessions scheduled yet. Configure timetables under Academics &amp; Classes.
                  </p>
                ) : (
                  <div className="divide-y divide-[#ECE8DF]">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#FAF9F5]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-[#171918]">
                              {s.subject_name} · {s.batch_name}
                            </p>
                            <StatusBadge label={s.status} />
                            <StatusBadge label={s.teaching_mode} />
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-[#78716C]">
                            {new Date(s.scheduled_start_at).toLocaleString([], {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                            {" · "}
                            {s.classroom_name || "Online Classroom"}
                          </p>
                        </div>
                        <Link
                          href={`/institute/attendance?session=${s.id}`}
                          className="shrink-0 rounded-lg border border-[#DDD8CC] bg-white px-3 py-1.5 text-xs font-medium text-[#171918] transition-colors hover:border-[#1B4332] hover:text-[#1B4332]"
                        >
                          Register
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Batch Seat Occupancy Ledger */}
              <section className="rounded-xl border border-[#E6E2D8] bg-white p-5">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#171918]">Batch Seat Utilization</h2>
                    <p className="text-xs text-[#78716C]">Active enrollments against configured batch caps</p>
                  </div>
                  {hasPermission("academics.read") ? (
                    <Link href="/institute/batches" className="text-xs font-semibold text-[#1B4332] hover:underline">
                      Manage Batches →
                    </Link>
                  ) : null}
                </div>
                {enrollment && enrollment.batch_utilization.length > 0 ? (
                  <div className="space-y-3.5">
                    {enrollment.batch_utilization.slice(0, 6).map((b) => (
                      <div key={b.batch_name}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-[#171918]">{b.batch_name}</span>
                          <span className="shrink-0 font-mono text-[#57534E] tabular-nums">
                            {b.active_enrollments} / {b.capacity} ({b.utilization_pct}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#ECE8DF]">
                          <div
                            className="h-1.5 rounded-full bg-[#1B4332]"
                            style={{ width: `${Math.min(100, b.utilization_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#78716C]">
                    Configure academic years, courses, and batches under Academics to track seat utilization.
                  </p>
                )}
              </section>
            </div>

            {/* Right Column: Clean Editorial Operations Index + Plan Ledger */}
            <div className="space-y-6 lg:col-span-4">
              <section className="overflow-hidden rounded-xl border border-[#E6E2D8] bg-white">
                <div className="border-b border-[#E6E2D8] px-5 py-4">
                  <h2 className="text-sm font-semibold text-[#171918]">
                    {roleCategory === "ACCOUNTANT"
                      ? "Finance Desk Workflows"
                      : roleCategory === "RECEPTIONIST"
                        ? "Front Desk & Admissions Workflows"
                        : "Coaching ERP Operations"}
                  </h2>
                </div>
                <div className="divide-y divide-[#ECE8DF]">
                  {quickLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="group flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[#FAF9F5]"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#171918] group-hover:text-[#1B4332]">{item.label}</p>
                        <p className="text-xs text-[#78716C]">{item.hint}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-[#A8A29E] group-hover:text-[#1B4332]" />
                    </Link>
                  ))}
                </div>
              </section>

              {data.subscription ? (
                <section className="rounded-xl border border-[#E6E2D8] bg-white p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#171918]">Institute Plan</h2>
                    <StatusBadge label={data.subscription.status} />
                  </div>
                  <dl className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#78716C]">Tier</dt>
                      <dd className="font-semibold text-[#171918]">{data.subscription.plan_name}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#78716C]">Staff Quota</dt>
                      <dd className="font-mono text-[#171918]">
                        {data.counts.active_members ?? "—"} / {data.subscription.max_staff}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#78716C]">Locale</dt>
                      <dd className="font-mono text-[#57534E]">
                        {data.institute.timezone} · {data.institute.currency}
                      </dd>
                    </div>
                  </dl>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
