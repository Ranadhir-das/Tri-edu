"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface StaffAnswerRow {
  id: string;
  question_type: string;
  prompt_text: string;
  max_marks: string;
  grading_rubric: string;
  descriptive_answer_text: string;
  numeric_answer_text: string;
  auto_marks_awarded: string | null;
  manual_marks_awarded: string | null;
  final_marks_awarded: string | null;
  grading_explanation: string;
  is_manually_graded: boolean;
}

interface StaffAttemptRow {
  id: string;
  student_name: string;
  admission_number: string;
  attempt_number: number;
  status: string;
  submitted_at: string | null;
  objective_marks: string;
  manual_marks: string;
  total_marks_obtained: string | null;
  answers: StaffAnswerRow[];
}

export default function ExamManualGradingPage() {
  const params = useParams<{ id: string }>();
  const { me } = useAuth();
  const [attempts, setAttempts] = useState<StaffAttemptRow[]>([]);
  const [marksByAns, setMarksByAns] = useState<Record<string, string>>({});
  const [feedbackByAns, setFeedbackByAns] = useState<Record<string, string>>({});
  const [notesByAns, setNotesByAns] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: StaffAttemptRow[] }>(
        `/api/v1/institutes/current/assessments/exams/${params.id}/attempts`,
      );
      setAttempts(res.data);
      setError("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load grading queue.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: StaffAttemptRow[] }>(
          `/api/v1/institutes/current/assessments/exams/${params.id}/attempts`,
        );
        if (!active) return;
        setAttempts(res.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load grading queue.");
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

  const handleManualGrade = async (ans: StaffAnswerRow) => {
    const val = marksByAns[ans.id] ?? ans.manual_marks_awarded ?? "0";
    setBusyId(ans.id);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assessments/attempt-answers/${ans.id}/grade`, {
        method: "POST",
        body: {
          marks_awarded: val,
          feedback: feedbackByAns[ans.id] ?? "",
          private_examiner_notes: notesByAns[ans.id] ?? "",
        },
      });
      setNotice("Manual descriptive grade recorded in append-only ManualGradingRecord ledger.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Manual grading failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: "Examinations", href: "/institute/exams" },
          { label: "Exam Detail", href: `/institute/exams/${params.id}` },
          { label: "Manual Grading Queue" },
        ]}
        title="Examination Grading & Descriptive Evaluation"
        description="Objective responses are deterministically auto-graded using Decimal precision. Evaluate descriptive responses below; results remain DRAFT until explicitly published by an authorized reviewer."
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

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : attempts.length === 0 ? (
        <EmptyState
          title="No student attempts recorded yet"
          description="Submitted and in-progress student attempts will appear in this grading queue."
        />
      ) : (
        <div className="space-y-5">
          {attempts.map((att) => (
            <section key={att.id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-3">
                <div>
                  <h2 className="text-base font-semibold text-[#14171A]">
                    {att.student_name}{" "}
                    <span className="font-mono text-xs font-normal text-[#717680]">
                      ({att.admission_number} · Attempt #{att.attempt_number})
                    </span>
                  </h2>
                  <p className="font-mono text-xs text-[#525866]">
                    Objective: {att.objective_marks} · Manual: {att.manual_marks} · Total:{" "}
                    <strong>{att.total_marks_obtained ?? "Pending descriptive grade"}</strong>
                  </p>
                </div>
                <StatusBadge label={att.status} />
              </div>

              <div className="space-y-3">
                {att.answers.map((ans) => {
                  const isDesc = ans.question_type.includes("DESCRIPTIVE");
                  return (
                    <div key={ans.id} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#1B439B]">
                          {ans.question_type} · Max {ans.max_marks} marks
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#14171A]">
                          Awarded: {ans.final_marks_awarded ?? "Unscored"}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#14171A]">{ans.prompt_text}</p>

                      {isDesc ? (
                        <div className="grid gap-4 lg:grid-cols-2">
                          <div className="rounded-lg border border-[#D8D7D1] bg-white p-3">
                            <p className="mb-1 text-[11px] font-semibold uppercase text-[#717680]">
                              Student Written Response
                            </p>
                            <p className="whitespace-pre-wrap text-sm text-[#14171A]">
                              {ans.descriptive_answer_text || "(Blank response)"}
                            </p>
                            {ans.grading_rubric ? (
                              <p className="mt-2 border-t border-[#E6E5E0] pt-2 text-xs text-[#525866]">
                                <strong>Rubric:</strong> {ans.grading_rubric}
                              </p>
                            ) : null}
                          </div>

                          <div className="space-y-2 rounded-lg border border-[#D8D7D1] bg-white p-3">
                            <div className="grid gap-2 sm:grid-cols-2">
                              <div>
                                <label className="block text-[11px] font-medium text-[#374151]">
                                  Marks (0 – {ans.max_marks})
                                </label>
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0"
                                  max={ans.max_marks}
                                  value={marksByAns[ans.id] ?? ans.manual_marks_awarded ?? ""}
                                  onChange={(e) => setMarksByAns((p) => ({ ...p, [ans.id]: e.target.value }))}
                                  className="mt-0.5 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-sm"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  type="button"
                                  disabled={busyId === ans.id || att.status === "IN_PROGRESS"}
                                  onClick={() => handleManualGrade(ans)}
                                  className="w-full rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A] disabled:opacity-50"
                                >
                                  {busyId === ans.id ? "Saving..." : "Save Descriptive Score"}
                                </button>
                              </div>
                            </div>
                            <input
                              placeholder="Approved student feedback..."
                              value={feedbackByAns[ans.id] ?? ""}
                              onChange={(e) => setFeedbackByAns((p) => ({ ...p, [ans.id]: e.target.value }))}
                              className="w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs"
                            />
                            <input
                              placeholder="Private examiner note (never exposed to student/guardian)..."
                              value={notesByAns[ans.id] ?? ""}
                              onChange={(e) => setNotesByAns((p) => ({ ...p, [ans.id]: e.target.value }))}
                              className="w-full rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-[#525866]">
                          Auto-grading note: {ans.grading_explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </AppShell>
  );
}
