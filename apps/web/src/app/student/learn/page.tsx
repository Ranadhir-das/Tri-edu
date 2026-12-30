"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, BookOpen, FileCheck2, NotebookPen, Search, Video } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface StudentResource {
  id: string;
  title: string;
  description: string;
  chapter: string;
  subject_name: string;
  resource_type: string;
  allow_offline_download: boolean;
  external_url: string;
  current_file_summary: { id: string; original_filename: string; file_size_bytes: number; is_downloadable: boolean } | null;
}

interface StudentAssignment {
  id: string;
  title: string;
  chapter: string;
  subject_name: string;
  due_at: string;
  max_marks: string | null;
  instructions: string;
  status: string;
}

interface StudentExam {
  id: string;
  title: string;
  exam_type: string;
  subject_name: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  max_marks: string;
  max_attempts: number;
  derived_window_state: string;
  question_count: number;
  student_attempts_used: number;
  active_attempt_id: string | null;
  accommodation_extra_minutes: number;
}

export default function StudentLearnPortalPage() {
  const router = useRouter();
  const { me, loading: authLoading } = useAuth();
  const [resources, setResources] = useState<StudentResource[]>([]);
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [search, setSearch] = useState("");

  // Inline homework submission drawer
  const [activeHwId, setActiveHwId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [busy, setBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [resR, hwR, exR] = await Promise.all([
        apiRequest<{ data: StudentResource[] }>("/api/v1/institutes/current/content/resources"),
        apiRequest<{ data: StudentAssignment[] }>("/api/v1/institutes/current/assignments"),
        apiRequest<{ data: StudentExam[] }>("/api/v1/institutes/current/assessments/exams"),
      ]);
      setResources(resR.data);
      setAssignments(hwR.data);
      setExams(exR.data);
      setError("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load student learning portal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.active_membership) return;
    let active = true;
    void (async () => {
      try {
        const [resR, hwR, exR] = await Promise.all([
          apiRequest<{ data: StudentResource[] }>("/api/v1/institutes/current/content/resources"),
          apiRequest<{ data: StudentAssignment[] }>("/api/v1/institutes/current/assignments"),
          apiRequest<{ data: StudentExam[] }>("/api/v1/institutes/current/assessments/exams"),
        ]);
        if (!active) return;
        setResources(resR.data);
        setAssignments(hwR.data);
        setExams(exR.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load student learning portal.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, me, router]);

  const handleSubmitHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHwId || !answerText.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assignments/${activeHwId}/submit`, {
        method: "POST",
        body: {
          answer_text: answerText,
          idempotency_key: `web-hw-${activeHwId}-${Date.now()}`,
        },
      });
      setAnswerText("");
      setActiveHwId(null);
      setNotice("Homework submitted and version receipt saved.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Homework submission failed.");
    } finally {
      setBusy(false);
    }
  };

  const filteredResources = resources.filter(
    (r) =>
      !search ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.subject_name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[{ label: me?.active_membership?.institute_name || "Institute" }, { label: "Learn & Assessments" }]}
        title={`Welcome, ${me?.user.full_name || "Student"}`}
        description="Access verified study materials for your enrolled batches, submit homework with version receipts, and take scheduled timed examinations."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/student/live-classes"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E] bg-white px-3.5 py-2 text-xs font-medium text-[#0F766E] transition-colors hover:bg-[#F0FDFA]"
            >
              <Video className="h-3.5 w-3.5" />
              Live Classrooms
            </Link>
            <Link
              href="/student/results"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#115E59]"
            >
              <Award className="h-3.5 w-3.5" />
              View Published Results &amp; Progress
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Student Overview Counters */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Examinations</p>
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">{exams.length}</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]">
                <FileCheck2 className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Study Materials</p>
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">{resources.length}</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Homework</p>
                <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0B1324]">{assignments.length}</p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                <NotebookPen className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Scheduled & Active Examinations */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0B1324]">
                Examinations &amp; Chapter Tests ({exams.length})
              </h2>
              <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
                Server clock authoritative
              </span>
            </div>
            {exams.length === 0 ? (
              <EmptyState
                title="No published examinations right now"
                description="Scheduled quizzes and tests for your enrolled batches will appear here."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {exams.map((ex) => {
                  const canTake =
                    (ex.derived_window_state === "OPEN" && ex.student_attempts_used < ex.max_attempts) ||
                    Boolean(ex.active_attempt_id);
                  return (
                    <div
                      key={ex.id}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/80 p-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0B1324]">{ex.title}</p>
                            <p className="mt-0.5 text-xs text-[#64748B]">
                              {ex.subject_name} · {ex.question_count} questions · {ex.max_marks} marks
                            </p>
                          </div>
                          <StatusBadge label={ex.derived_window_state} />
                        </div>
                        <p className="font-mono text-xs text-[#475569]">
                          Duration: {ex.duration_minutes}m
                          {ex.accommodation_extra_minutes > 0 ? ` (+${ex.accommodation_extra_minutes}m approved)` : ""}
                          {" · "}Attempts: {ex.student_attempts_used}/{ex.max_attempts}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-3">
                        {ex.active_attempt_id ? (
                          <Link
                            href={`/student/exams/attempts/${ex.active_attempt_id}`}
                            className="rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
                          >
                            Resume Active Attempt →
                          </Link>
                        ) : canTake ? (
                          <Link
                            href={`/student/exams/${ex.id}`}
                            className="rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
                          >
                            Read Instructions &amp; Start
                          </Link>
                        ) : (
                          <Link
                            href="/student/results"
                            className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
                          >
                            Check Published Results
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Private Learning Resources */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-semibold text-[#0B1324]">
                  Authorized Study Materials ({filteredResources.length})
                </h2>
                <div className="relative w-full sm:w-52">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter notes..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pr-3 pl-8 text-xs focus:border-[#0F766E]"
                  />
                </div>
              </div>
              {filteredResources.length === 0 ? (
                <p className="text-xs text-[#64748B]">No published study materials available for your batch yet.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {filteredResources.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#0B1324]">{r.title}</p>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {r.subject_name} {r.chapter ? `· ${r.chapter}` : ""}
                        </p>
                        {r.allow_offline_download ? (
                          <span className="mt-1.5 inline-block rounded-md border border-[#CCFBF1] bg-[#F0FDFA] px-2 py-0.5 text-[10px] font-medium text-[#0F766E]">
                            Mobile Offline Eligible
                          </span>
                        ) : null}
                      </div>
                      {r.current_file_summary?.is_downloadable ? (
                        <a
                          href={`/api/v1/institutes/current/content/files/${r.current_file_summary.id}/download`}
                          className="shrink-0 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
                        >
                          Download PDF
                        </a>
                      ) : r.external_url ? (
                        <a
                          href={r.external_url}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F766E] transition-colors hover:border-[#0F766E]"
                        >
                          Open Link
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Homework Assignments */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <h2 className="mb-4 text-sm font-semibold text-[#0B1324]">
                Homework &amp; Assignments ({assignments.length})
              </h2>
              {assignments.length === 0 ? (
                <p className="text-xs text-[#64748B]">No open homework assignments for your enrolled batches.</p>
              ) : (
                <div className="space-y-3">
                  {assignments.map((a) => (
                    <div key={a.id} className="space-y-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#0B1324]">{a.title}</p>
                          <p className="mt-0.5 text-xs text-[#64748B]">
                            {a.subject_name} · Due {new Date(a.due_at).toLocaleDateString()} · {a.max_marks} marks
                          </p>
                        </div>
                        <StatusBadge label={a.status} />
                      </div>
                      {a.instructions ? <p className="text-xs leading-relaxed text-[#475569]">{a.instructions}</p> : null}

                      {activeHwId === a.id ? (
                        <form onSubmit={handleSubmitHomework} className="space-y-2.5 pt-2">
                          <textarea
                            required
                            rows={3}
                            value={answerText}
                            onChange={(e) => setAnswerText(e.target.value)}
                            placeholder="Write your homework answer or derivation summary..."
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm focus:border-[#0F766E]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#115E59]"
                            >
                              {busy ? "Submitting..." : "Submit Final Answer"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveHwId(null)}
                              className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#334155]"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveHwId(a.id);
                            setAnswerText("");
                          }}
                          className="rounded-lg border border-[#0F766E] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F766E] transition-colors hover:bg-[#F0FDFA]"
                        >
                          Write / Submit Answer
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
