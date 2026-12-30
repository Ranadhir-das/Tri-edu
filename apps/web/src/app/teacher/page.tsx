"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Clock,
  FileCheck2,
  FileQuestion,
  FolderLock,
  Layers,
  NotebookPen,
  Video,
} from "lucide-react";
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
        breadcrumbs={[{ label: me.active_membership.institute_name }, { label: "Teacher Workspace" }]}
        title={`Welcome, ${me.user.full_name}`}
        description="Your assigned class sessions, teaching rosters, classroom attendance registers, and work attendance. Financial administration is hidden from faculty accounts by default."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/institute/attendance/staff"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#115E59]"
            >
              <Clock className="h-3.5 w-3.5" />
              Work Check-In / Out
            </Link>
            <Link
              href="/select-membership"
              className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
            >
              Switch Institute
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
        <div className="mb-5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      <div className="space-y-6">
        {/* Real Faculty Summary Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Assigned Sessions</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">{sessions.length}</p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]">
              <CalendarClock className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Active Batches</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">{batches.length}</p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Faculty Notices</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">
                {inbox.length}
                {unreadNotices > 0 ? (
                  <span className="ml-2 text-xs font-semibold text-[#0F766E]">{unreadNotices} unread</span>
                ) : null}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Assigned Class Sessions & Teaching Workflows */}
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0B1324]">
                  Assigned Class Sessions ({sessions.length})
                </h2>
                <Link
                  href="/institute/attendance"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Open Attendance Register
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {sessions.length === 0 ? (
                <EmptyState
                  title="No assigned class sessions scheduled"
                  description="Once your institute coordinator assigns you to a batch timetable, live scheduled sessions will appear here."
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {sessions.map((s) => (
                    <div key={s.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#0B1324]">
                            {s.subject_name} — {s.batch_name}
                          </p>
                          <StatusBadge label={s.status} />
                          <StatusBadge label={s.teaching_mode} />
                        </div>
                        <p className="mt-1 font-mono text-xs text-[#64748B]">
                          {new Date(s.scheduled_start_at).toLocaleString([], {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {" · "}
                          {s.classroom_name || "Online"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {s.status === "SCHEDULED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "start")}
                            className="rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
                          >
                            Start Class
                          </button>
                        ) : null}
                        {s.status === "STARTED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "complete")}
                            className="rounded-lg border border-[#0F766E] bg-white px-3 py-1.5 text-xs font-medium text-[#0F766E] transition-colors hover:bg-[#F0FDFA]"
                          >
                            Complete
                          </button>
                        ) : null}
                        <Link
                          href={`/institute/attendance?session=${s.id}`}
                          className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
                        >
                          Attendance
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="mb-4 text-sm font-semibold text-[#0B1324]">Assigned Batches ({batches.length})</h2>
              {batches.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active batch teaching assignments found.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {batches.map((b) => {
                    const pct = b.capacity > 0 ? Math.min(100, Math.round((b.active_enrollment_count / b.capacity) * 100)) : 0;
                    return (
                      <div key={b.id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#0B1324]">{b.name}</p>
                            <p className="truncate text-xs text-[#64748B]">
                              {b.course_name} ({b.code})
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#0F766E]">
                            {b.active_enrollment_count}/{b.capacity}
                          </span>
                        </div>
                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div className="h-1.5 rounded-full bg-[#0F766E]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="mb-4 text-sm font-semibold text-[#0B1324]">
                Teaching, Resources &amp; Assessment Workflows
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    href: "/institute/resources",
                    title: "My Learning Resources",
                    desc: "Upload & publish batch notes",
                    icon: FolderLock,
                  },
                  {
                    href: "/institute/assignments",
                    title: "Homework & Grading",
                    desc: "Review submissions & marks",
                    icon: NotebookPen,
                  },
                  {
                    href: "/institute/question-bank",
                    title: "Question Bank",
                    desc: "Versioned objective & essay items",
                    icon: FileQuestion,
                  },
                  {
                    href: "/institute/exams",
                    title: "Exams & Subjective Queue",
                    desc: "Build tests & grade answers",
                    icon: FileCheck2,
                  },
                ].map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <Link
                      key={tile.href}
                      href={tile.href}
                      className="group rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3.5 transition-all hover:border-[#0F766E] hover:bg-[#F0FDFA]/50"
                    >
                      <Icon className="mb-2 h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                      <p className="text-xs font-semibold text-[#0B1324]">{tile.title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#64748B]">{tile.desc}</p>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-[#CBD5E1] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]">
                    <Video className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#0B1324]">Live Interactive Classrooms</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">
                      Host scheduled ONLINE and HYBRID classrooms with backend-issued short-lived LiveKit credentials,
                      moderated chat, raise-hand queue, and duration-verified attendance reconciliation.
                    </p>
                  </div>
                </div>
                <Link
                  href="/institute/live-classes"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#115E59]"
                >
                  Open Live Classrooms
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          </div>

          {/* Right: Context & Notices */}
          <div className="space-y-6 lg:col-span-4">
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="mb-3 text-sm font-semibold text-[#0B1324]">Assigned Context</h2>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-xs text-[#64748B]">Institute</dt>
                  <dd className="truncate text-right text-xs font-semibold text-[#0B1324]">
                    {me.active_membership.institute_name}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-xs text-[#64748B]">Role</dt>
                  <dd>
                    <StatusBadge label={me.active_membership.role_name} variant="info" />
                  </dd>
                </div>
                <div className="border-t border-[#E2E8F0] pt-3">
                  <dt className="text-xs text-[#64748B]">Authorized Branch(es)</dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {branches.length > 0 ? (
                      branches.map((b) => (
                        <span
                          key={b.id}
                          className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-medium text-[#0B1324]"
                        >
                          {b.name} ({b.code})
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-[#64748B]">All branches</span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0B1324]">Recent Notices ({inbox.length})</h2>
                <Link href="/institute/notices" className="text-xs font-medium text-[#0F766E] hover:underline">
                  View Inbox
                </Link>
              </div>
              {inbox.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-xs text-[#64748B]">
                  No notices in your faculty inbox yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {inbox.slice(0, 4).map((n) => (
                    <div key={n.id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                      <p className="text-xs font-semibold text-[#0B1324]">{n.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#475569]">{n.body}</p>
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
