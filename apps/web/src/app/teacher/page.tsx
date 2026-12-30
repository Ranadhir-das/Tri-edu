"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Clock, Radio } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface BranchRow {
  id: string;
  code: string;
  name: string;
}

interface SessionRow {
  id: string;
  batch_code: string;
  batch_name: string;
  subject_name: string;
  classroom_name: string | null;
  teaching_mode: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  status: string;
}

interface BatchRow {
  id: string;
  code: string;
  name: string;
  course_name: string;
  active_enrollment_count: number;
  capacity: number;
}

interface InboxItem {
  id: string;
  title: string;
  body: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export default function TeacherDashboardPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [brRes, seRes, baRes, inRes] = await Promise.all([
        apiRequest<PaginatedResponse<BranchRow>>("/api/v1/institutes/current/branches"),
        apiRequest<PaginatedResponse<SessionRow>>("/api/v1/institutes/current/academics/sessions?page_size=20"),
        apiRequest<PaginatedResponse<BatchRow>>("/api/v1/institutes/current/academics/batches?page_size=20"),
        apiRequest<{ data: { notifications: InboxItem[] } }>("/api/v1/institutes/current/notices/inbox").catch(
          () => ({ data: { notifications: [] as InboxItem[] } }),
        ),
      ]);
      setBranches(brRes.data);
      setSessions(seRes.data);
      setBatches(baRes.data);
      setInbox(inRes.data.notifications);
      setError("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load faculty workspace.");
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
      let active = true;
      void (async () => {
        try {
          const [brRes, seRes, baRes, inRes] = await Promise.all([
            apiRequest<PaginatedResponse<BranchRow>>("/api/v1/institutes/current/branches"),
            apiRequest<PaginatedResponse<SessionRow>>("/api/v1/institutes/current/academics/sessions?page_size=20"),
            apiRequest<PaginatedResponse<BatchRow>>("/api/v1/institutes/current/academics/batches?page_size=20"),
            apiRequest<{ data: { notifications: InboxItem[] } }>("/api/v1/institutes/current/notices/inbox").catch(
              () => ({ data: { notifications: [] as InboxItem[] } }),
            ),
          ]);
          if (!active) return;
          setBranches(brRes.data);
          setSessions(seRes.data);
          setBatches(baRes.data);
          setInbox(inRes.data.notifications);
        } catch (err) {
          if (active) {
            setError(err instanceof ApiClientError ? err.message : "Could not load faculty workspace.");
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

  if (loading || fetching || !me?.active_membership) {
    return (
      <AppShell surface="teacher">
        <LoadingSkeleton rows={4} />
      </AppShell>
    );
  }

  const handleSessionAction = async (sessionId: string, action: "start" | "complete") => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/academics/sessions/${sessionId}/${action}`, {
        method: "POST",
        body: {},
      });
      setNotice(`Class session ${action === "start" ? "started" : "marked completed"}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Session update failed.");
    } finally {
      setBusy(false);
    }
  };

  const unreadNotices = inbox.filter((n) => !n.is_read).length;

  return (
    <AppShell surface="teacher">
      <PageHeader
        breadcrumbs={[{ label: me.active_membership.institute_name }, { label: "Faculty Workspace" }]}
        title={`Welcome, ${me.user.full_name}`}
        description="Assigned classes, live classrooms, attendance registers, and student coursework."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/institute/live-classes"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-[#FAF8F3] transition-colors hover:bg-[#143326]"
            >
              <Radio className="h-3.5 w-3.5" />
              Live Classrooms
            </Link>
            <Link
              href="/institute/attendance/staff"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD8CC] bg-white px-3.5 py-2 text-xs font-medium text-[#171918] transition-colors hover:border-[#1B4332]"
            >
              <Clock className="h-3.5 w-3.5 text-[#57534E]" />
              Work Check-In / Out
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error} onRetry={loadData} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-5 rounded-xl border border-[#C5DDD0] bg-[#EEF5F1] px-4 py-3 text-sm text-[#1B4332]">
          {notice}
        </div>
      ) : null}

      <div className="space-y-6">
        {/* Clean Horizontal Faculty Strip */}
        <section className="grid grid-cols-3 divide-x divide-[#E6E2D8] overflow-hidden rounded-xl border border-[#E6E2D8] bg-white">
          <div className="p-4 sm:p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">Assigned Sessions</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#171918] tabular-nums">{sessions.length}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">Active Batches</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#171918] tabular-nums">{batches.length}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">Notices</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold text-[#171918] tabular-nums">
              {inbox.length}
              {unreadNotices > 0 ? (
                <span className="ml-2 font-sans text-xs font-semibold text-[#B85D19]">{unreadNotices} unread</span>
              ) : null}
            </p>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <section className="overflow-hidden rounded-xl border border-[#E6E2D8] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E2D8] px-5 py-4">
                <h2 className="text-sm font-semibold text-[#171918]">Assigned Class Sessions ({sessions.length})</h2>
                <Link href="/institute/attendance" className="text-xs font-semibold text-[#1B4332] hover:underline">
                  Open Attendance Register →
                </Link>
              </div>
              {sessions.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title="No assigned class sessions scheduled"
                    description="Once your institute coordinator assigns you to a batch timetable, live scheduled sessions will appear here."
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#ECE8DF]">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-[#FAF9F5] sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#171918]">
                            {s.subject_name} — {s.batch_name}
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
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {s.status === "SCHEDULED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "start")}
                            className="rounded-lg bg-[#1B4332] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#143326]"
                          >
                            Start Class
                          </button>
                        ) : null}
                        {s.status === "STARTED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "complete")}
                            className="rounded-lg border border-[#1B4332] bg-white px-3 py-1.5 text-xs font-medium text-[#1B4332] hover:bg-[#EEF5F1]"
                          >
                            Complete
                          </button>
                        ) : null}
                        <Link
                          href={`/institute/attendance?session=${s.id}`}
                          className="rounded-lg border border-[#DDD8CC] bg-white px-3 py-1.5 text-xs font-medium text-[#171918] hover:border-[#1B4332]"
                        >
                          Attendance
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[#E6E2D8] bg-white p-5">
              <h2 className="mb-4 text-sm font-semibold text-[#171918]">Assigned Batches ({batches.length})</h2>
              {batches.length === 0 ? (
                <p className="text-xs text-[#78716C]">No active batch teaching assignments found.</p>
              ) : (
                <div className="divide-y divide-[#ECE8DF]">
                  {batches.map((b) => {
                    const pct =
                      b.capacity > 0 ? Math.min(100, Math.round((b.active_enrollment_count / b.capacity) * 100)) : 0;
                    return (
                      <div key={b.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <div className="min-w-0">
                            <span className="font-semibold text-[#171918]">{b.name}</span>
                            <span className="ml-2 text-xs text-[#78716C]">
                              {b.course_name} ({b.code})
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#1B4332]">
                            {b.active_enrollment_count}/{b.capacity}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ECE8DF]">
                          <div className="h-1.5 rounded-full bg-[#1B4332]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-6 lg:col-span-4">
            <section className="overflow-hidden rounded-xl border border-[#E6E2D8] bg-white">
              <div className="border-b border-[#E6E2D8] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-[#171918]">Coursework &amp; Assessments</h2>
              </div>
              <div className="divide-y divide-[#ECE8DF]">
                {[
                  { href: "/institute/live-classes", label: "Live Interactive Classrooms", hint: "Host video & audio sessions" },
                  { href: "/institute/resources", label: "Learning Resources", hint: "Upload & publish batch notes" },
                  { href: "/institute/assignments", label: "Homework & Grading", hint: "Review submissions & marks" },
                  { href: "/institute/question-bank", label: "Question Bank", hint: "Versioned objective & essay items" },
                  { href: "/institute/exams", label: "Examinations & Grading", hint: "Create tests & grade papers" },
                ].map((item) => (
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

            <section className="rounded-xl border border-[#E6E2D8] bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-[#171918]">Assigned Context</h2>
              <dl className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#78716C]">Institute</dt>
                  <dd className="truncate text-right font-semibold text-[#171918]">
                    {me.active_membership.institute_name}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#78716C]">Role</dt>
                  <dd>
                    <StatusBadge label={me.active_membership.role_name} variant="neutral" />
                  </dd>
                </div>
                <div className="border-t border-[#ECE8DF] pt-2.5">
                  <dt className="text-[#78716C]">Authorized Branch(es)</dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {branches.length > 0 ? (
                      branches.map((b) => (
                        <span
                          key={b.id}
                          className="rounded-md border border-[#E6E2D8] bg-[#FAF9F5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#171918]"
                        >
                          {b.name} ({b.code})
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#78716C]">All branches</span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-[#E6E2D8] bg-white p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#171918]">Recent Notices ({inbox.length})</h2>
                <Link href="/institute/notices" className="text-xs font-semibold text-[#1B4332] hover:underline">
                  Inbox
                </Link>
              </div>
              {inbox.length === 0 ? (
                <p className="text-xs text-[#78716C]">No notices in your faculty inbox yet.</p>
              ) : (
                <div className="divide-y divide-[#ECE8DF]">
                  {inbox.slice(0, 4).map((n) => (
                    <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                      <p className="text-xs font-semibold text-[#171918]">{n.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#57534E]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
