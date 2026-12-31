"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface SubmissionVersionRow {
  id: string;
  version_number: number;
  answer_text: string;
  is_late: boolean;
  submitted_at: string;
}

interface StaffSubmissionRow {
  id: string;
  student_name: string;
  admission_number: string;
  status: string;
  current_version_number: number;
  is_late: boolean;
  marks_obtained: string | null;
  student_feedback: string;
  private_grader_notes: string;
  feedback_published: boolean;
  versions: SubmissionVersionRow[];
}

interface QueuePayload {
  assignment: {
    id: string;
    title: string;
    batch_name: string;
    subject_name: string;
    max_marks: string | null;
    due_at: string;
    instructions: string;
    status: string;
  };
  submissions: StaffSubmissionRow[];
  not_submitted_students: Array<{ student_profile_id: string; full_name: string; admission_number: string }>;
}

export default function AssignmentGradingDetailPage() {
  const params = useParams<{ id: string }>();
  const { me } = useAuth();
  const [queue, setQueue] = useState<QueuePayload | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [marks, setMarks] = useState("");
  const [studentFeedback, setStudentFeedback] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [publishNow, setPublishNow] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: QueuePayload }>(
        `/api/v1/institutes/current/assignments/${params.id}/submissions`,
      );
      setQueue(res.data);
      setError("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load submission queue.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: QueuePayload }>(
          `/api/v1/institutes/current/assignments/${params.id}/submissions`,
        );
        if (!active) return;
        setQueue(res.data);
        const first = res.data.submissions[0];
        if (first) {
          setSelectedId(first.id);
          setMarks(first.marks_obtained ?? "");
          setStudentFeedback(first.student_feedback ?? "");
          setPrivateNotes(first.private_grader_notes ?? "");
        }
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load submission queue.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.id]);

  const surface =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT"
      ? "teacher"
      : "institute";

  const selected = queue?.submissions.find((s) => s.id === selectedId) || queue?.submissions[0] || null;

  const selectSub = (s: StaffSubmissionRow) => {
    setSelectedId(s.id);
    setMarks(s.marks_obtained ?? "");
    setStudentFeedback(s.student_feedback ?? "");
    setPrivateNotes(s.private_grader_notes ?? "");
  };

  const handleGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assignments/submissions/${selected.id}/grade`, {
        method: "POST",
        body: {
          marks_obtained: marks !== "" ? marks : null,
          student_feedback: studentFeedback,
          private_grader_notes: privateNotes,
          publish_feedback: publishNow,
        },
      });
      setNotice(
        `Saved grade for ${selected.student_name} (${publishNow ? "feedback published" : "held in draft"}).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Grading failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleReturn = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assignments/submissions/${selected.id}/return`, {
        method: "POST",
        body: {
          student_feedback: studentFeedback || "Please revise your derivations and resubmit.",
          private_grader_notes: privateNotes,
        },
      });
      setNotice(`Returned ${selected.student_name}'s submission for correction.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Return failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: "Homework", href: "/institute/assignments" },
          { label: queue?.assignment.title || "Submission Queue" },
        ]}
        title={queue ? `Grading Queue: ${queue.assignment.title}` : "Homework Grading Queue"}
        description={
          queue
            ? `${queue.assignment.subject_name} · ${queue.assignment.batch_name} · Max Marks: ${queue.assignment.max_marks || "Unscored"} · Private grader notes are never shown to students or guardians.`
            : "Loading assignment details..."
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {loading || !queue ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left: Submitted & Missing Rosters */}
          <div className="space-y-4">
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                Submitted ({queue.submissions.length})
              </h2>
              {queue.submissions.length === 0 ? (
                <p className="text-xs text-[#717680]">No student submissions received yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {queue.submissions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectSub(s)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        selected?.id === s.id
                          ? "border-[#1B439B] bg-[#EEF3FF]"
                          : "border-[#E6E5E0] hover:bg-[#FBFAF8]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[#14171A]">{s.student_name}</p>
                        <StatusBadge label={s.status} />
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#717680]">
                        {s.admission_number} · v{s.current_version_number}
                        {s.is_late ? " · LATE" : ""}
                        {s.marks_obtained !== null ? ` · ${s.marks_obtained}/${queue.assignment.max_marks}` : ""}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4 space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#92400E]">
                Not Submitted ({queue.not_submitted_students.length})
              </h2>
              {queue.not_submitted_students.length === 0 ? (
                <p className="text-xs text-[#166534]">All enrolled batch students have submitted.</p>
              ) : (
                <ul className="space-y-1 text-xs text-[#525866]">
                  {queue.not_submitted_students.map((st) => (
                    <li key={st.student_profile_id} className="flex justify-between">
                      <span>{st.full_name}</span>
                      <span className="font-mono text-[#717680]">{st.admission_number}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Right Split-View: Student Submission Versions + Grading Form */}
          <div className="lg:col-span-2">
            {!selected ? (
              <EmptyState
                title="Select a submission to grade"
                description="Choose any student on the left to inspect immutable version history, enter exact marks, and publish feedback."
              />
            ) : (
              <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#14171A]">{selected.student_name}</h3>
                    <p className="font-mono text-xs text-[#717680]">
                      {selected.admission_number} · Latest Version v{selected.current_version_number}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={selected.feedback_published ? "FEEDBACK PUBLISHED" : "FEEDBACK DRAFT"}
                      variant={selected.feedback_published ? "success" : "warning"}
                    />
                    <StatusBadge label={selected.status} />
                  </div>
                </div>

                {/* Immutable Version History */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                    Preserved Submission Versions ({selected.versions.length})
                  </p>
                  {selected.versions.map((v) => (
                    <div key={v.id} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3.5">
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-[#1B439B]">
                          Version {v.version_number} {v.is_late ? "(LATE)" : ""}
                        </span>
                        <span className="font-mono text-[#717680]">
                          {new Date(v.submitted_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm text-[#14171A]">{v.answer_text}</p>
                    </div>
                  ))}
                </div>

                {/* Teacher Grading Controls */}
                <form onSubmit={handleGrade} className="space-y-4 border-t border-[#E6E5E0] pt-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[#374151]">
                        Marks Obtained (Max {queue.assignment.max_marks || "N/A"})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        max={queue.assignment.max_marks || undefined}
                        value={marks}
                        onChange={(e) => setMarks(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#374151]">
                        <input
                          type="checkbox"
                          checked={publishNow}
                          onChange={(e) => setPublishNow(e.target.checked)}
                        />
                        Publish marks &amp; student feedback immediately
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#374151]">
                      Student &amp; Guardian Approved Feedback
                    </label>
                    <textarea
                      rows={2}
                      value={studentFeedback}
                      onChange={(e) => setStudentFeedback(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#92400E]">
                      Private Grader Notes (Staff-Only — Never Exposed to Students or Guardians)
                    </label>
                    <textarea
                      rows={2}
                      value={privateNotes}
                      onChange={(e) => setPrivateNotes(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
                    >
                      Save Grade
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReturn}
                      className="rounded-lg border border-[#D8D7D1] bg-white px-4 py-2 text-xs font-medium text-[#14171A] hover:border-[#92400E]"
                    >
                      Return for Correction
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
