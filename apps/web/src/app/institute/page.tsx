"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Radio } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { cleanDisplayName, formatMoney } from "@/lib/formatters";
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
      hint: "Enquiry follow-ups and new admissions",
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/students",
      label: "Student Directory",
      hint: "Profiles, linked guardians, and bulk CSV",
      visible: hasPermission("admissions.read") || hasPermission("admissions.manage"),
    },
    {
      href: "/institute/timetable",
      label: "Timetable & Classes",
      hint: "Weekly schedules and room allocation",
      visible: hasPermission("academics.read"),
    },
    {
      href: "/institute/live-classes",
      label: "Live Classrooms",
      hint: "Schedule and host interactive classes",
      visible: hasPermission("live.session.host") || hasPermission("academics.manage"),
    },
    {
      href: "/institute/attendance",
      label: "Student Attendance",
      hint: "Registers, QR check-in, and reviews",
      visible: hasPermission("attendance.manage"),
    },
    {
      href: "/institute/learning",
      label: "Learning & Exams",
      hint: "Study notes, homework, tests, and results",
      visible: hasPermission("lms.content.manage") || hasPermission("assessments.manage"),
    },
    {
      href: "/institute/fees",
      label: "Fees & Receipts",
      hint: "Fee plans, installments, and payments",
      visible: hasPermission("finance.read") || hasPermission("finance.manage"),
    },
    {
      href: "/institute/reports",
      label: "Reports & Exports",
      hint: "Attendance, enrollment, and dues CSV",
      visible: hasPermission("reports.read"),
    },
  ].filter((item) => item.visible);

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: data?.institute.name || "Institute" }, { label: "Dashboard" }]}
        title={data?.institute.name || "Institute Workspace"}
        description="Live enrollment, upcoming classes, batch capacity, and fee collection summary."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {hasPermission("admissions.manage") ? (
              <Link
                href="/institute/admissions"
                className="inline-flex h-9 items-center rounded-xl border border-[#D8D7D1] bg-white px-3.5 text-[13px] font-semibold text-[#14171A] transition-colors hover:bg-[#F6F6F4]"
              >
                New Admission
              </Link>
            ) : null}
            {hasPermission("live.session.host") || hasPermission("academics.manage") ? (
              <Link
                href="/institute/live-classes"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1B439B] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                <Radio className="h-3.5 w-3.5" />
                Live Classes
              </Link>
            ) : null}
          </div>
        }
      />

      {error ? (
        <div className="mb-6">
          <ErrorBanner message={error.message} requestId={error.requestId} />
        </div>
      ) : null}

      {data ? (
        <div className="space-y-7">
          {/* Balanced 4-Card Summary Row */}
          <section
            aria-label="Institute operational summary"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <p className="text-[12.5px] font-medium text-[#717680]">Active Branches</p>
              <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#14171A] tabular-nums">
                {data.counts.active_branches}
                {data.subscription ? (
                  <span className="ml-1.5 font-sans text-sm font-normal text-[#868C98]">
                    / {data.subscription.max_branches}
                  </span>
                ) : null}
              </p>
              <p className="mt-2 text-xs text-[#525866]">{data.subscription?.plan_name || "Active plan"}</p>
            </div>

            {enrollment ? (
              <>
                <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                  <p className="text-[12.5px] font-medium text-[#717680]">Active Students</p>
                  <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#14171A] tabular-nums">
                    {enrollment.summary.active_students}
                    {data.subscription ? (
                      <span className="ml-1.5 font-sans text-sm font-normal text-[#868C98]">
                        / {data.subscription.max_students}
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-2 text-xs text-[#525866]">
                    {enrollment.summary.total_students} total registered
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                  <p className="text-[12.5px] font-medium text-[#717680]">Admissions Enquiries</p>
                  <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#14171A] tabular-nums">
                    {enrollment.summary.total_enquiries}
                    <span className="ml-2 font-sans text-xs font-semibold text-[#1B439B]">
                      {enrollment.summary.enquiry_conversion_pct}% converted
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-[#525866]">
                    {enrollment.summary.converted_enquiries} admitted
                  </p>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <p className="text-[12.5px] font-medium text-[#717680]">Active Staff &amp; Members</p>
                <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#14171A] tabular-nums">
                  {data.counts.active_members ?? "—"}
                </p>
                <p className="mt-2 text-xs text-[#525866]">Authorized institute users</p>
              </div>
            )}

            {finance ? (
              <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <p className="text-[12.5px] font-medium text-[#717680]">Fee Collections</p>
                <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#15803D] tabular-nums">
                  {formatMoney(finance.total_recorded_collections, finance.currency)}
                </p>
                <p className="mt-2 text-xs font-medium text-[#B45309] tabular-nums">
                  Due: {formatMoney(finance.outstanding_dues, finance.currency)}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <p className="text-[12.5px] font-medium text-[#717680]">Pending Invitations</p>
                <p className="mt-2 font-mono text-[26px] font-bold leading-none tracking-tight text-[#14171A] tabular-nums">
                  {data.counts.pending_invitations ?? "—"}
                </p>
                <p className="mt-2 text-xs text-[#525866]">Awaiting onboarding</p>
              </div>
            )}
          </section>

          {/* Primary Content + Right Operations Column */}
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
            <div className="space-y-7 lg:col-span-8">
              <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFED] px-6 py-4">
                  <div>
                    <h2 className="text-[15px] font-bold text-[#14171A]">Class Schedule</h2>
                    <p className="text-xs text-[#717680]">Upcoming in-person, online, and hybrid sessions</p>
                  </div>
                  {hasPermission("academics.read") ? (
                    <Link
                      href="/institute/timetable"
                      className="text-[13px] font-semibold text-[#1B439B] hover:underline"
                    >
                      Open Timetable →
                    </Link>
                  ) : null}
                </div>
                {sessions.length === 0 ? (
                  <p className="px-6 py-10 text-center text-[13.5px] text-[#717680]">
                    No class sessions scheduled yet. Add weekly slots under Timetable.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1F1ED]">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-[#FBFAF8]"
                      >
                        <div className="flex min-w-0 items-center gap-4">
                          <div className="w-[82px] shrink-0 rounded-xl bg-[#F6F6F4] px-2.5 py-2 text-center">
                            <p className="text-xs font-bold text-[#14171A]">
                              {new Date(s.scheduled_start_at).toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </p>
                            <p className="text-[11px] text-[#717680]">
                              {new Date(s.scheduled_start_at).toLocaleDateString([], {
                                month: "short",
                                day: "numeric",
                              })}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[14.5px] font-semibold text-[#14171A]">
                                {s.subject_name} · {s.batch_name}
                              </p>
                              <StatusBadge label={s.status} />
                            </div>
                            <p className="mt-0.5 text-xs text-[#525866]">
                              {s.teacher_name ? `${cleanDisplayName(s.teacher_name)} · ` : ""}
                              {s.classroom_name || "Online Classroom"}
                            </p>
                          </div>
                        </div>
                        <Link
                          href={`/institute/attendance?session=${s.id}`}
                          className="shrink-0 rounded-xl border border-[#D8D7D1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#1B439B] hover:text-[#1B439B]"
                        >
                          Attendance
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <div className="mb-5 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-bold text-[#14171A]">Batch Capacity</h2>
                    <p className="text-xs text-[#717680]">Current student enrollments against seat limits</p>
                  </div>
                  {hasPermission("academics.read") ? (
                    <Link
                      href="/institute/batches"
                      className="text-[13px] font-semibold text-[#1B439B] hover:underline"
                    >
                      Manage Batches →
                    </Link>
                  ) : null}
                </div>
                {enrollment && enrollment.batch_utilization.length > 0 ? (
                  <div className="space-y-4">
                    {enrollment.batch_utilization.slice(0, 6).map((b) => (
                      <div key={b.batch_name}>
                        <div className="flex items-center justify-between gap-2 text-[13.5px]">
                          <span className="truncate font-semibold text-[#14171A]">{b.batch_name}</span>
                          <span className="shrink-0 font-mono text-xs text-[#525866] tabular-nums">
                            {b.active_enrollments} / {b.capacity} ({b.utilization_pct}%)
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFEFED]">
                          <div
                            className="h-2 rounded-full bg-[#1B439B]"
                            style={{ width: `${Math.min(100, b.utilization_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[13px] text-[#717680]">
                    Add courses and batches under Academics to track seat utilization.
                  </p>
                )}
              </section>
            </div>

            <div className="space-y-7 lg:col-span-4">
              <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <div className="border-b border-[#EFEFED] px-5 py-4">
                  <h2 className="text-[15px] font-bold text-[#14171A]">
                    {roleCategory === "ACCOUNTANT"
                      ? "Finance Shortcuts"
                      : roleCategory === "RECEPTIONIST"
                        ? "Front Desk Shortcuts"
                        : "Quick Access"}
                  </h2>
                </div>
                <div className="divide-y divide-[#F1F1ED]">
                  {quickLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#FBFAF8]"
                    >
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#14171A] group-hover:text-[#1B439B]">
                          {item.label}
                        </p>
                        <p className="mt-0.5 text-xs text-[#717680]">{item.hint}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1B439B]" />
                    </Link>
                  ))}
                </div>
              </section>

              {data.subscription ? (
                <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                  <div className="mb-3.5 flex items-center justify-between">
                    <h2 className="text-[14.5px] font-bold text-[#14171A]">Subscription Plan</h2>
                    <StatusBadge label={data.subscription.status} />
                  </div>
                  <dl className="space-y-2.5 text-[13px]">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#717680]">Plan</dt>
                      <dd className="font-semibold text-[#14171A]">{data.subscription.plan_name}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#717680]">Staff limit</dt>
                      <dd className="font-mono text-xs text-[#14171A]">
                        {data.counts.active_members ?? "—"} / {data.subscription.max_staff}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#717680]">Timezone</dt>
                      <dd className="text-xs text-[#525866]">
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
