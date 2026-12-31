"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Download, Radio, Search, Smartphone, Video } from "lucide-react";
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

interface StudentLiveRoomBrief {
  id: string;
  title: string;
  subject_name: string;
  host_teacher_name: string;
  status: string;
  scheduled_start_at: string;
}

export default function StudentLearnPortalPage() {
  const router = useRouter();
  const { me, loading: authLoading } = useAuth();
  const [resources, setResources] = useState<StudentResource[]>([]);
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [liveRooms, setLiveRooms] = useState<StudentLiveRoomBrief[]>([]);
  const [search, setSearch] = useState("");

  const [activeHwId, setActiveHwId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [busy, setBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [resR, hwR, exR, liveR] = await Promise.all([
        apiRequest<{ data: StudentResource[] }>("/api/v1/institutes/current/content/resources"),
        apiRequest<{ data: StudentAssignment[] }>("/api/v1/institutes/current/assignments"),
        apiRequest<{ data: StudentExam[] }>("/api/v1/institutes/current/assessments/exams"),
        apiRequest<{ data: { rooms: StudentLiveRoomBrief[] } }>("/api/v1/institutes/current/live-classes/rooms").catch(
          () => ({ data: { rooms: [] as StudentLiveRoomBrief[] } }),
        ),
      ]);
      setResources(resR.data);
      setAssignments(hwR.data);
      setExams(exR.data);
      setLiveRooms(liveR.data.rooms);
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
        const [resR, hwR, exR, liveR] = await Promise.all([
          apiRequest<{ data: StudentResource[] }>("/api/v1/institutes/current/content/resources"),
          apiRequest<{ data: StudentAssignment[] }>("/api/v1/institutes/current/assignments"),
          apiRequest<{ data: StudentExam[] }>("/api/v1/institutes/current/assessments/exams"),
          apiRequest<{ data: { rooms: StudentLiveRoomBrief[] } }>(
            "/api/v1/institutes/current/live-classes/rooms",
          ).catch(() => ({ data: { rooms: [] as StudentLiveRoomBrief[] } })),
        ]);
        if (!active) return;
        setResources(resR.data);
        setAssignments(hwR.data);
        setExams(exR.data);
        setLiveRooms(liveR.data.rooms);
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

  const activeLiveRoom = liveRooms.find((r) => r.status === "LIVE");

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[{ label: me?.active_membership?.institute_name || "Institute" }, { label: "Study Desk" }]}
        title={`Welcome, ${me?.user.full_name || "Student"}`}
        description="Live classes, verified study notes, homework submissions, and scheduled tests."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/student/live-classes"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B439B] bg-white px-3.5 py-2 text-xs font-semibold text-[#1B439B] transition-colors hover:bg-[#EEF3FF]"
            >
              <Video className="h-3.5 w-3.5" />
              Live Classrooms
            </Link>
            <Link
              href="/student/results"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#15357A]"
            >
              <Award className="h-3.5 w-3.5" />
              Published Results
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
        <div className="mb-5 rounded-xl border border-[#BBF7D0] bg-[#EEF3FF] px-4 py-3 text-sm text-[#1B439B]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Active Live Classroom Callout (if class is LIVE right now) */}
          {activeLiveRoom ? (
            <section className="flex flex-col gap-4 rounded-xl border border-[#1B439B] bg-[#1B439B] p-5 text-[#FFFFFF] sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 rounded-md bg-white/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-[#FFFFFF]">
                  <Radio className="h-3.5 w-3.5 text-emerald-300" />
                  LIVE CLASS IN SESSION
                </div>
                <h2 className="mt-2 font-editorial text-xl font-semibold text-white">{activeLiveRoom.title}</h2>
                <p className="mt-0.5 text-xs text-[#D8E6DD]">
                  {activeLiveRoom.subject_name} · Teacher: {activeLiveRoom.host_teacher_name}
                </p>
              </div>
              <Link
                href={`/student/live-classes/${activeLiveRoom.id}`}
                className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#FFFFFF] px-4 py-2.5 text-xs font-semibold text-[#1B439B] transition-colors hover:bg-white"
              >
                Enter Live Classroom →
              </Link>
            </section>
          ) : null}

          {/* Horizontal Student Study Strip + Android APK Banner */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section className="grid grid-cols-1 divide-y divide-[#E6E5E0] sm:grid-cols-3 sm:divide-x sm:divide-y-0 overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] lg:col-span-7">
              <div className="p-4 sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#717680]">Examinations</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-[#14171A]">{exams.length}</p>
              </div>
              <div className="p-4 sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#717680]">Study Notes</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-[#14171A]">{resources.length}</p>
              </div>
              <div className="p-4 sm:p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#717680]">Homework</p>
                <p className="mt-1.5 font-mono text-2xl font-semibold text-[#14171A]">{assignments.length}</p>
              </div>
            </section>

            <section className="flex items-center justify-between gap-4 rounded-xl border border-[#E6E5E0] bg-[#FBFAF8] p-4 sm:px-5 lg:col-span-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1B439B] text-[#FFFFFF]">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#14171A]">Tri - Edu Student Android App</p>
                  <p className="text-xs text-[#525866]">Live classes, offline notes &amp; timed tests on phone</p>
                </div>
              </div>
              <a
                href="/downloads/tri-edu-student-v1.1.0.apk"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                <Download className="h-3.5 w-3.5" />
                APK v1.1.0
              </a>
            </section>
          </div>

          {/* Examinations & Chapter Tests */}
          <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] px-5 py-4">
              <h2 className="text-sm font-semibold text-[#14171A]">Examinations &amp; Chapter Tests ({exams.length})</h2>
              <span className="text-xs text-[#717680]">Timed · Auto-saved continuously</span>
            </div>
            {exams.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No published examinations right now"
                  description="Scheduled quizzes and tests for your enrolled batches will appear here."
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 divide-y divide-[#F1F1ED] md:grid-cols-2 md:divide-y-0 md:divide-x">
                {exams.map((ex) => {
                  const canTake =
                    (ex.derived_window_state === "OPEN" && ex.student_attempts_used < ex.max_attempts) ||
                    Boolean(ex.active_attempt_id);
                  return (
                    <div key={ex.id} className="flex flex-col justify-between gap-4 p-5">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#14171A]">{ex.title}</p>
                            <p className="mt-0.5 text-xs text-[#717680]">
                              {ex.subject_name} · {ex.question_count} questions · {ex.max_marks} marks
                            </p>
                          </div>
                          <StatusBadge label={ex.derived_window_state} />
                        </div>
                        <p className="font-mono text-xs text-[#525866]">
                          Duration: {ex.duration_minutes}m
                          {ex.accommodation_extra_minutes > 0 ? ` (+${ex.accommodation_extra_minutes}m)` : ""}
                          {" · "}Attempts: {ex.student_attempts_used}/{ex.max_attempts}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ex.active_attempt_id ? (
                          <Link
                            href={`/student/exams/attempts/${ex.active_attempt_id}`}
                            className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#15357A]"
                          >
                            Resume Active Attempt →
                          </Link>
                        ) : canTake ? (
                          <Link
                            href={`/student/exams/${ex.id}`}
                            className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#15357A]"
                          >
                            Read Instructions &amp; Start
                          </Link>
                        ) : (
                          <Link
                            href="/student/results"
                            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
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
            {/* Study Materials */}
            <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <div className="flex flex-col gap-2.5 border-b border-[#E6E5E0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-sm font-semibold text-[#14171A]">
                  Study Materials ({filteredResources.length})
                </h2>
                <div className="relative w-full sm:w-52">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter notes..."
                    className="w-full rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] py-1.5 pr-3 pl-8 text-xs focus:border-[#1B439B] focus:bg-white"
                  />
                </div>
              </div>
              {filteredResources.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#717680]">No published study materials for your batch yet.</p>
              ) : (
                <div className="divide-y divide-[#F1F1ED]">
                  {filteredResources.map((r) => (
                    <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 hover:bg-[#FBFAF8]">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#14171A]">{r.title}</p>
                        <p className="mt-0.5 text-xs text-[#717680]">
                          {r.subject_name} {r.chapter ? `· ${r.chapter}` : ""}
                        </p>
                        {r.allow_offline_download ? (
                          <span className="mt-1.5 inline-block rounded-md border border-[#BBF7D0] bg-[#EEF3FF] px-2 py-0.5 text-xs font-medium text-[#1B439B]">
                            Offline Ready on Android App
                          </span>
                        ) : null}
                      </div>
                      {r.current_file_summary?.is_downloadable ? (
                        <a
                          href={`/api/v1/institutes/current/content/files/${r.current_file_summary.id}/download`}
                          className="shrink-0 rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#14171A] hover:border-[#1B439B] hover:text-[#1B439B]"
                        >
                          Download PDF
                        </a>
                      ) : r.external_url ? (
                        <a
                          href={r.external_url}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#1B439B] hover:border-[#1B439B]"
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
            <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
              <div className="border-b border-[#E6E5E0] px-5 py-4">
                <h2 className="text-sm font-semibold text-[#14171A]">Homework &amp; Assignments ({assignments.length})</h2>
              </div>
              {assignments.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#717680]">No open homework assignments for your enrolled batches.</p>
              ) : (
                <div className="divide-y divide-[#F1F1ED]">
                  {assignments.map((a) => (
                    <div key={a.id} className="space-y-2.5 px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#14171A]">{a.title}</p>
                          <p className="mt-0.5 text-xs text-[#717680]">
                            {a.subject_name} · Due {new Date(a.due_at).toLocaleDateString()} · {a.max_marks} marks
                          </p>
                        </div>
                        <StatusBadge label={a.status} />
                      </div>
                      {a.instructions ? <p className="text-xs leading-relaxed text-[#525866]">{a.instructions}</p> : null}

                      {activeHwId === a.id ? (
                        <form onSubmit={handleSubmitHomework} className="space-y-2.5 pt-2">
                          <textarea
                            required
                            rows={3}
                            value={answerText}
                            onChange={(e) => setAnswerText(e.target.value)}
                            placeholder="Write your homework answer or derivation summary..."
                            className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm focus:border-[#1B439B]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-lg bg-[#1B439B] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#15357A]"
                            >
                              {busy ? "Submitting..." : "Submit Final Answer"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveHwId(null)}
                              className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#525866]"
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
                          className="rounded-lg border border-[#1B439B] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1B439B] hover:bg-[#EEF3FF]"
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
