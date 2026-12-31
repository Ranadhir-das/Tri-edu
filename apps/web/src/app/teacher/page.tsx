"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Clock, Radio } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { cleanDisplayName } from "@/lib/formatters";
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
        breadcrumbs={[{ label: me.active_membership.institute_name }, { label: "Faculty Desk" }]}
        title={`Hello, ${cleanDisplayName(me.user.full_name, "Teacher")}`}
        description="Your assigned classes, live classrooms, attendance registers, and student coursework."
        action={
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/institute/attendance/staff"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#D8D7D1] bg-white px-3.5 text-[13px] font-semibold text-[#14171A] transition-colors hover:bg-[#F6F6F4]"
            >
              <Clock className="h-3.5 w-3.5 text-[#525866]" />
              Shift Check-In
            </Link>
            <Link
              href="/institute/live-classes"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0F6B61] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#0B534B]"
            >
              <Radio className="h-3.5 w-3.5" />
              Live Classrooms
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-6">
          <ErrorBanner message={error} onRetry={loadData} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-6 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-[13.5px] font-medium text-[#15803D]">
          {notice}
        </div>
      ) : null}

      <div className="space-y-7">
        {/* Clean 3-Card Faculty Summary */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
            <p className="text-[12.5px] font-medium text-[#717680]">Assigned Sessions</p>
            <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
              {sessions.length}
            </p>
            <p className="mt-2 text-xs text-[#525866]">Scheduled on your timetable</p>
          </div>
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
            <p className="text-[12.5px] font-medium text-[#717680]">Active Batches</p>
            <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#0F6B61] tabular-nums">
              {batches.length}
            </p>
            <p className="mt-2 text-xs text-[#525866]">Current teaching assignments</p>
          </div>
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
            <p className="text-[12.5px] font-medium text-[#717680]">Notices</p>
            <p className="mt-2 font-mono text-[26px] font-bold leading-none text-[#14171A] tabular-nums">
              {inbox.length}
              {unreadNotices > 0 ? (
                <span className="ml-2 font-sans text-xs font-semibold text-[#B45309]">
                  {unreadNotices} unread
                </span>
              ) : null}
            </p>
            <p className="mt-2 text-xs text-[#525866]">Institute announcements</p>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
          <div className="space-y-7 lg:col-span-8">
            <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEFED] px-6 py-4">
                <div>
                  <h2 className="text-[15px] font-bold text-[#14171A]">Assigned Class Sessions</h2>
                  <p className="text-xs text-[#717680]">Start classes or open student attendance registers</p>
                </div>
                <Link
                  href="/institute/attendance"
                  className="text-[13px] font-semibold text-[#0F6B61] hover:underline"
                >
                  Open Registers →
                </Link>
              </div>
              {sessions.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No assigned sessions yet"
                    description="Classes scheduled for your batches will appear here automatically."
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#F1F1ED]">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-col gap-3 px-6 py-4 transition-colors hover:bg-[#FBFAF8] sm:flex-row sm:items-center sm:justify-between"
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
                            {s.classroom_name || "Online Classroom"}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {s.status === "SCHEDULED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "start")}
                            className="rounded-xl bg-[#0F6B61] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B534B]"
                          >
                            Start Class
                          </button>
                        ) : null}
                        {s.status === "STARTED" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSessionAction(s.id, "complete")}
                            className="rounded-xl border border-[#0F6B61] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F6B61] transition-colors hover:bg-[#EAF7F4]"
                          >
                            Complete
                          </button>
                        ) : null}
                        <Link
                          href={`/institute/attendance?session=${s.id}`}
                          className="rounded-xl border border-[#D8D7D1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#0F6B61] hover:text-[#0F6B61]"
                        >
                          Attendance
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <h2 className="mb-4 text-[15px] font-bold text-[#14171A]">Assigned Batches</h2>
              {batches.length === 0 ? (
                <p className="text-[13px] text-[#717680]">No active batch teaching assignments found.</p>
              ) : (
                <div className="divide-y divide-[#F1F1ED]">
                  {batches.map((b) => {
                    const pct =
                      b.capacity > 0 ? Math.min(100, Math.round((b.active_enrollment_count / b.capacity) * 100)) : 0;
                    return (
                      <div key={b.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-[14px]">
                          <div className="min-w-0">
                            <span className="font-semibold text-[#14171A]">{b.name}</span>
                            <span className="ml-2 text-xs text-[#717680]">
                              {b.course_name} ({b.code})
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#0F6B61]">
                            {b.active_enrollment_count} / {b.capacity}
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFEFED]">
                          <div className="h-2 rounded-full bg-[#0F6B61]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-7 lg:col-span-4">
            <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <div className="border-b border-[#EFEFED] px-5 py-4">
                <h2 className="text-[15px] font-bold text-[#14171A]">Coursework &amp; Exams</h2>
              </div>
              <div className="divide-y divide-[#F1F1ED]">
                {[
                  { href: "/institute/live-classes", label: "Live Classrooms", hint: "Host interactive video & audio classes" },
                  { href: "/institute/resources", label: "Study Materials", hint: "Upload and publish PDF notes" },
                  { href: "/institute/assignments", label: "Homework & Grading", hint: "Review submissions and feedback" },
                  { href: "/institute/question-bank", label: "Question Bank", hint: "Manage versioned exam questions" },
                  { href: "/institute/exams", label: "Examinations", hint: "Build tests and grade answers" },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#FBFAF8]"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#14171A] group-hover:text-[#0F6B61]">
                        {item.label}
                      </p>
                      <p className="mt-0.5 text-xs text-[#717680]">{item.hint}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#0F6B61]" />
                  </Link>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-bold text-[#14171A]">Recent Notices</h2>
                <Link href="/institute/notices" className="text-xs font-semibold text-[#0F6B61] hover:underline">
                  View all
                </Link>
              </div>
              {inbox.length === 0 ? (
                <p className="text-xs text-[#717680]">No announcements in your inbox yet.</p>
              ) : (
                <div className="divide-y divide-[#F1F1ED]">
                  {inbox.slice(0, 4).map((n) => (
                    <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="text-[13px] font-semibold text-[#14171A]">{n.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#525866]">{n.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {branches.length > 0 ? (
              <section className="rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
                <h2 className="mb-3 text-[14px] font-bold text-[#14171A]">Assigned Branches</h2>
                <div className="flex flex-wrap gap-2">
                  {branches.map((b) => (
                    <span
                      key={b.id}
                      className="rounded-lg border border-[#E6E5E0] bg-[#F6F6F4] px-2.5 py-1 text-xs font-medium text-[#14171A]"
                    >
                      {b.name}
                    </span>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
