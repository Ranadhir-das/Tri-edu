"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

  return (
    <AppShell surface="teacher">
      <PageHeader
        breadcrumbs={[{ label: me.active_membership.institute_name }, { label: "Teacher Workspace" }]}
        title={`Welcome, ${me.user.full_name}`}
        description="Your assigned class sessions, teaching rosters, classroom attendance registers, and work attendance. Financial administration is hidden from faculty accounts by default."
        action={
          <div className="flex gap-2">
            <Link
              href="/institute/attendance/staff"
              className="rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
            >
              Work Check-In / Out
            </Link>
            <Link
              href="/select-membership"
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1324] hover:border-[#0F766E]"
            >
              Switch Institute
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadData} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left: Assigned Class Sessions */}
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B1324]">
                Assigned Class Sessions ({sessions.length})
              </h2>
              <Link href="/institute/attendance" className="text-xs font-medium text-[#0F766E] hover:underline">
                Open Attendance Register →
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
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[#0B1324]">
                          {s.subject_name} — {s.batch_name}
                        </p>
                        <StatusBadge label={s.status} />
                        <StatusBadge label={s.teaching_mode} />
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-[#64748B]">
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
                    <div className="flex items-center gap-2">
                      {s.status === "SCHEDULED" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSessionAction(s.id, "start")}
                          className="rounded-md bg-[#0F766E] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#115E59]"
                        >
                          Start Class
                        </button>
                      ) : null}
                      {s.status === "STARTED" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSessionAction(s.id, "complete")}
                          className="rounded-md border border-[#0F766E] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F766E]"
                        >
                          Complete
                        </button>
                      ) : null}
                      <Link
                        href={`/institute/attendance?session=${s.id}`}
                        className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0B1324] hover:border-[#0F766E]"
                      >
                        Attendance
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0B1324]">Assigned Batches ({batches.length})</h2>
            {batches.length === 0 ? (
              <p className="text-xs text-[#64748B]">No active batch teaching assignments found.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {batches.map((b) => (
                  <div key={b.id} className="rounded-md border border-[#E2E8F0] p-3">
                    <p className="text-sm font-medium text-[#0B1324]">{b.name}</p>
                    <p className="text-xs text-[#64748B]">{b.course_name} ({b.code})</p>
                    <p className="mt-1.5 font-mono text-xs text-[#0F766E]">
                      {b.active_enrollment_count} / {b.capacity} enrolled students
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0B1324]">Teaching, Resources &amp; Assessment Workflows</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                href="/institute/resources"
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 hover:border-[#0F766E]"
              >
                <p className="text-xs font-semibold text-[#0B1324]">My Learning Resources</p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">Upload &amp; publish batch notes</p>
              </Link>
              <Link
                href="/institute/assignments"
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 hover:border-[#0F766E]"
              >
                <p className="text-xs font-semibold text-[#0B1324]">Homework &amp; Grading</p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">Review submissions &amp; marks</p>
              </Link>
              <Link
                href="/institute/question-bank"
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 hover:border-[#0F766E]"
              >
                <p className="text-xs font-semibold text-[#0B1324]">Question Bank</p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">Versioned objective &amp; essay items</p>
              </Link>
              <Link
                href="/institute/exams"
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 hover:border-[#0F766E]"
              >
                <p className="text-xs font-semibold text-[#0B1324]">Exams &amp; Subjective Queue</p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">Build tests &amp; grade answers</p>
              </Link>
            </div>
          </section>

          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0B1324]">Live Interactive Classrooms</h2>
                <p className="text-xs text-[#64748B]">
                  Host scheduled ONLINE and HYBRID classrooms with backend-issued short-lived LiveKit credentials, moderated chat, raise-hand queue, and duration-verified attendance reconciliation.
                </p>
              </div>
              <Link
                href="/institute/live-classes"
                className="rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
              >
                Open Live Classrooms →
              </Link>
            </div>
          </section>
        </div>

        {/* Right: Context & Notices */}
        <div className="space-y-4">
          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0B1324]">Assigned Context</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#475569]">Institute</dt>
                <dd className="font-medium text-[#0B1324]">{me.active_membership.institute_name}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#475569]">Role</dt>
                <dd><StatusBadge label={me.active_membership.role_name} variant="info" /></dd>
              </div>
              <div>
                <dt className="text-[#475569]">Authorized Branch(es)</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {branches.length > 0 ? (
                    branches.map((b) => (
                      <span
                        key={b.id}
                        className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-[#0B1324]"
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

          <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0B1324]">Recent Notices ({inbox.length})</h2>
              <Link href="/institute/notices" className="text-xs font-medium text-[#0F766E] hover:underline">
                Inbox
              </Link>
            </div>
            {inbox.length === 0 ? (
              <p className="text-xs text-[#64748B]">No notices in your faculty inbox yet.</p>
            ) : (
              <div className="space-y-2">
                {inbox.slice(0, 4).map((n) => (
                  <div key={n.id} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <p className="text-xs font-semibold text-[#0B1324]">{n.title}</p>
                    <p className="mt-0.5 text-xs text-[#475569] line-clamp-2">{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
