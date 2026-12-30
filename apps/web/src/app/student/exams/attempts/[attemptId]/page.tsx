"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface AttemptQuestion {
  index: number;
  version_item_id: string;
  question_type: string;
  prompt_text: string;
  marks: string;
  negative_marks: string;
  multi_select_rule: string | null;
  options: Array<{ id: string; text: string }>;
  saved_answer: {
    selected_option_ids: string[];
    numeric_answer_text: string;
    descriptive_answer_text: string;
    marked_for_review: boolean;
    client_seq: number;
  };
}

interface AttemptPayload {
  id: string;
  exam_id: string;
  exam_title: string;
  instructions: string;
  attempt_number: number;
  status: string;
  attempt_version: number;
  effective_duration_minutes: number;
  accommodation_extra_minutes: number;
  server_now: string;
  server_deadline_at: string;
  remaining_seconds: number;
  submitted_at: string | null;
  max_marks: string;
  questions: AttemptQuestion[];
}

interface LocalAnswerState {
  selected_option_ids: string[];
  numeric_answer_text: string;
  descriptive_answer_text: string;
  marked_for_review: boolean;
  client_seq: number;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function StudentExamAttemptRunnerPage() {
  const params = useParams<{ attemptId: string }>();
  const [attempt, setAttempt] = useState<AttemptPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, LocalAnswerState>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [saveState, setSaveState] = useState<"SAVED" | "SAVING" | "UNSAVED" | "ERROR">("SAVED");
  const [online, setOnline] = useState(true);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [receipt, setReceipt] = useState<{
    receipt_reference: string;
    submitted_at: string | null;
    status: string;
    results_visibility_note: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const seqRef = useRef(1);
  const versionRef = useRef(1);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: AttemptPayload }>(
          `/api/v1/institutes/current/assessments/attempts/${params.attemptId}`,
        );
        if (!active) return;
        const att = res.data;
        setAttempt(att);
        versionRef.current = att.attempt_version;
        setRemainingSec(att.remaining_seconds);
        const initMap: Record<string, LocalAnswerState> = {};
        let maxSeq = 1;
        for (const q of att.questions) {
          initMap[q.version_item_id] = { ...q.saved_answer };
          if (q.saved_answer.client_seq > maxSeq) maxSeq = q.saved_answer.client_seq;
        }
        seqRef.current = maxSeq;
        setAnswers(initMap);
        if (att.status !== "IN_PROGRESS") {
          setReceipt({
            receipt_reference: `SUB-${att.id.slice(0, 8).toUpperCase()}`,
            submitted_at: att.submitted_at,
            status: att.status,
            results_visibility_note: "Marks and feedback appear once authorized results are published.",
          });
        }
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load exam attempt.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.attemptId]);

  useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS" || receipt) return;
    const t = setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [attempt, receipt]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const persistAnswer = useCallback(
    (vitemId: string, nextVal: LocalAnswerState) => {
      saveChainRef.current = saveChainRef.current.then(async () => {
        setSaveState("SAVING");
        try {
          const res = await apiRequest<{
            data: {
              attempt_version: number;
              remaining_seconds: number;
              expired_finalized: boolean;
              status: string;
            };
          }>(`/api/v1/institutes/current/assessments/attempts/${params.attemptId}/answers`, {
            method: "PUT",
            body: {
              expected_attempt_version: versionRef.current,
              client_op_id: `web-save-${nextVal.client_seq}-${Date.now()}`,
              answers: [{ version_item_id: vitemId, ...nextVal }],
            },
          });
          versionRef.current = res.data.attempt_version;
          setRemainingSec(res.data.remaining_seconds);
          setSaveState("SAVED");
          setError("");
          if (res.data.expired_finalized) {
            setReceipt({
              receipt_reference: `SUB-${params.attemptId.slice(0, 8).toUpperCase()}`,
              submitted_at: new Date().toISOString(),
              status: res.data.status,
              results_visibility_note:
                "Server deadline reached. All acknowledged answers were automatically finalized.",
            });
          }
        } catch (err) {
          setSaveState("ERROR");
          setError(err instanceof ApiClientError ? err.message : "Autosave paused — check connection and retry.");
        }
      });
    },
    [params.attemptId],
  );

  const updateCurrentAnswer = (vitemId: string, patch: Partial<LocalAnswerState>) => {
    seqRef.current += 1;
    const prev = answers[vitemId] || {
      selected_option_ids: [],
      numeric_answer_text: "",
      descriptive_answer_text: "",
      marked_for_review: false,
      client_seq: 0,
    };
    const nextVal: LocalAnswerState = { ...prev, ...patch, client_seq: seqRef.current };
    setAnswers((all) => ({ ...all, [vitemId]: nextVal }));
    setSaveState("UNSAVED");
    void persistAnswer(vitemId, nextVal);
  };

  const handleFinalSubmit = async () => {
    setSubmitting(true);
    setError("");
    try {
      const res = await apiRequest<{
        data: {
          receipt_reference: string;
          submitted_at: string | null;
          status: string;
          results_visibility_note: string;
        };
      }>(`/api/v1/institutes/current/assessments/attempts/${params.attemptId}/submit`, {
        method: "POST",
        body: { idempotency_key: `web-submit-${params.attemptId}` },
      });
      setReceipt(res.data);
      setShowReviewModal(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !attempt) {
    return (
      <div className="min-h-dvh bg-[#F7F8FA] p-4 sm:p-6">
        <div className="mx-auto max-w-4xl">
          <LoadingSkeleton rows={6} />
        </div>
      </div>
    );
  }

  const isAnswered = (q: AttemptQuestion): boolean => {
    const a = answers[q.version_item_id];
    if (!a) return false;
    return (
      a.selected_option_ids.length > 0 ||
      a.numeric_answer_text.trim().length > 0 ||
      a.descriptive_answer_text.trim().length > 0
    );
  };

  const answeredCount = attempt.questions.filter(isAnswered).length;
  const markedCount = attempt.questions.filter((q) => answers[q.version_item_id]?.marked_for_review).length;

  // Locked Submission Receipt View
  if (receipt) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F8FA] px-4 py-12">
        <main className="w-full max-w-xl space-y-5 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.06)] sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
              Locked Submission Receipt
            </p>
            <StatusBadge label={receipt.status} variant="success" />
          </div>
          <h1 className="text-xl font-semibold text-[#111827]">{attempt.exam_title}</h1>
          <dl className="space-y-2.5 border-y border-[#E5E7EB] py-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280]">Receipt Reference</dt>
              <dd className="font-mono font-semibold text-[#111827]">{receipt.receipt_reference}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280]">Server Submitted At</dt>
              <dd className="font-mono text-xs text-[#111827]">
                {receipt.submitted_at ? new Date(receipt.submitted_at).toLocaleString() : "Recorded"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#6B7280]">Questions Answered</dt>
              <dd className="font-mono text-[#111827]">
                {answeredCount} / {attempt.questions.length}
              </dd>
            </div>
          </dl>
          <p className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 text-xs leading-relaxed text-[#4B5563]">
            {receipt.results_visibility_note}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/student/learn"
              className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
            >
              Return to Learning Portal
            </Link>
            <Link
              href="/student/results"
              className="rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F9FAFB]"
            >
              Check Results Page
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const currentQ = attempt.questions[currentIdx];
  const curAns = answers[currentQ.version_item_id] || {
    selected_option_ids: [],
    numeric_answer_text: "",
    descriptive_answer_text: "",
    marked_for_review: false,
    client_seq: 0,
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F7F8FA] text-[#111827]">
      {/* Fixed Distraction-Free Timed Exam Header */}
      <header className="z-20 shrink-0 border-b border-[#E5E7EB] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#6B7280]">
              Attempt #{attempt.attempt_number} · Max {attempt.max_marks} marks
            </p>
            <h1 className="truncate text-sm font-semibold text-[#111827] sm:text-base">{attempt.exam_title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                online
                  ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                  : "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
              }`}
            >
              {online ? "Online" : "Offline — Retrying"}
            </span>
            <span className="hidden rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 font-mono text-[11px] text-[#4B5563] sm:inline-block">
              Autosave: {saveState}
            </span>
            <span
              aria-live="polite"
              className={`rounded-lg px-3 py-1 font-mono text-sm font-semibold tabular-nums ${
                remainingSec < 300 ? "bg-[#FEF2F2] text-[#991B1B] ring-1 ring-[#FECACA]" : "bg-[#111827] text-white"
              }`}
            >
              {formatSeconds(remainingSec)}
            </span>
            <button
              type="button"
              onClick={() => setShowReviewModal(true)}
              className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
            >
              Review &amp; Submit
            </button>
          </div>
        </div>
      </header>

      {/* Independently Scrollable Exam Body */}
      <main id="main-content" className="ed-scrollbar flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto max-w-6xl">
          {error ? (
            <div className="mb-4">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Active Question Panel */}
            <section className="space-y-5 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 lg:col-span-9">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-[#1D4ED8]">
                    Question {currentIdx + 1} of {attempt.questions.length}
                  </span>
                  <StatusBadge label={currentQ.question_type} variant="info" />
                </div>
                <span className="font-mono text-xs text-[#4B5563]">
                  +{currentQ.marks} marks {Number(currentQ.negative_marks) > 0 ? `/ -${currentQ.negative_marks}` : ""}
                </span>
              </div>

              <p className="text-base leading-relaxed text-[#111827]">{currentQ.prompt_text}</p>

              {/* Objective Choice Options */}
              {currentQ.question_type === "SINGLE_CHOICE" || currentQ.question_type === "TRUE_FALSE" ? (
                <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
                  {currentQ.options.map((opt) => {
                    const selected = curAns.selected_option_ids.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCurrentAnswer(currentQ.version_item_id, { selected_option_ids: [opt.id] })}
                        className={`flex w-full items-center gap-3 rounded-lg border p-3.5 text-left text-sm transition-colors ${
                          selected
                            ? "border-[#1D4ED8] bg-[#EFF6FF] font-medium text-[#111827]"
                            : "border-[#D1D5DB] bg-white hover:bg-[#F9FAFB]"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            selected ? "border-[#1D4ED8] bg-[#1D4ED8]" : "border-[#9CA3AF]"
                          }`}
                        />
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {currentQ.question_type === "MULTI_SELECT" ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#6B7280]">
                    Select all that apply ({currentQ.multi_select_rule || "EXACT_MATCH"}).
                  </p>
                  {currentQ.options.map((opt) => {
                    const selected = curAns.selected_option_ids.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? curAns.selected_option_ids.filter((id) => id !== opt.id)
                            : [...curAns.selected_option_ids, opt.id];
                          updateCurrentAnswer(currentQ.version_item_id, { selected_option_ids: next });
                        }}
                        className={`flex w-full items-center gap-3 rounded-lg border p-3.5 text-left text-sm transition-colors ${
                          selected
                            ? "border-[#1D4ED8] bg-[#EFF6FF] font-medium text-[#111827]"
                            : "border-[#D1D5DB] bg-white hover:bg-[#F9FAFB]"
                        }`}
                      >
                        <input type="checkbox" readOnly checked={selected} className="h-4 w-4" />
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {currentQ.question_type === "NUMERIC" ? (
                <div>
                  <label className="block text-xs font-semibold text-[#374151]">Numeric Answer</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={curAns.numeric_answer_text}
                    onChange={(e) =>
                      updateCurrentAnswer(currentQ.version_item_id, { numeric_answer_text: e.target.value })
                    }
                    placeholder="Enter exact numerical value..."
                    className="mt-1.5 w-full max-w-xs rounded-lg border border-[#D1D5DB] px-3.5 py-2.5 font-mono text-sm focus:border-[#1D4ED8]"
                  />
                </div>
              ) : null}

              {currentQ.question_type.includes("DESCRIPTIVE") ? (
                <div>
                  <label className="block text-xs font-semibold text-[#374151]">Written Response</label>
                  <textarea
                    rows={6}
                    value={curAns.descriptive_answer_text}
                    onChange={(e) =>
                      updateCurrentAnswer(currentQ.version_item_id, { descriptive_answer_text: e.target.value })
                    }
                    placeholder="Write your clear step-by-step response..."
                    className="mt-1.5 w-full rounded-lg border border-[#D1D5DB] px-3.5 py-2.5 text-sm focus:border-[#1D4ED8]"
                  />
                </div>
              ) : null}
            </section>

            {/* Question Navigator Sidebar */}
            <aside className="h-fit space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#4B5563]">Question Navigator</h2>
              <div className="grid grid-cols-5 gap-2">
                {attempt.questions.map((q, idx) => {
                  const answered = isAnswered(q);
                  const marked = answers[q.version_item_id]?.marked_for_review;
                  const active = idx === currentIdx;
                  return (
                    <button
                      key={q.version_item_id}
                      type="button"
                      onClick={() => setCurrentIdx(idx)}
                      aria-label={`Question ${idx + 1}`}
                      className={`flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        active
                          ? "border-[#111827] bg-[#111827] text-white"
                          : marked
                            ? "border-[#F59E0B] bg-[#FFFBEB] text-[#92400E]"
                            : answered
                              ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                              : "border-[#D1D5DB] bg-white text-[#4B5563] hover:border-[#1D4ED8]"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1.5 border-t border-[#E5E7EB] pt-3 text-xs text-[#4B5563]">
                <p>
                  Answered: <strong className="font-mono text-[#1D4ED8]">{answeredCount}</strong> /{" "}
                  {attempt.questions.length}
                </p>
                <p>
                  Unanswered: <strong className="font-mono">{attempt.questions.length - answeredCount}</strong>
                </p>
                <p>
                  Marked for Review: <strong className="font-mono text-[#92400E]">{markedCount}</strong>
                </p>
              </div>
            </aside>
          </div>
        </div>
      </main>

      {/* Fixed Bottom Exam Controls Bar */}
      <footer className="shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() =>
              updateCurrentAnswer(currentQ.version_item_id, {
                marked_for_review: !curAns.marked_for_review,
              })
            }
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              curAns.marked_for_review
                ? "border-[#F59E0B] bg-[#FFFBEB] text-[#92400E]"
                : "border-[#D1D5DB] bg-white text-[#4B5563] hover:bg-[#F9FAFB]"
            }`}
          >
            {curAns.marked_for_review ? "Marked for Review ★" : "Mark for Review"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] disabled:opacity-40"
            >
              ← Previous
            </button>
            {currentIdx < attempt.questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(attempt.questions.length - 1, i + 1))}
                className="rounded-lg bg-[#111827] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1F2937]"
              >
                Next →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowReviewModal(true)}
                className="rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF]"
              >
                Review Summary →
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Pre-Submission Review & Lock Confirmation Modal */}
      {showReviewModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-[#111827]">Review &amp; Confirm Final Submission</h2>
            <p className="text-xs leading-relaxed text-[#4B5563]">
              Once submitted, your answers are locked read-only and cannot be edited. Verify your summary below:
            </p>
            <dl className="space-y-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 text-xs">
              <div className="flex justify-between">
                <dt>Total Questions</dt>
                <dd className="font-mono font-semibold">{attempt.questions.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Answered</dt>
                <dd className="font-mono font-semibold text-[#1D4ED8]">{answeredCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Unanswered</dt>
                <dd className="font-mono font-semibold text-[#991B1B]">{attempt.questions.length - answeredCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Marked for Review</dt>
                <dd className="font-mono font-semibold text-[#92400E]">{markedCount}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="rounded-lg border border-[#D1D5DB] px-3.5 py-2 text-xs font-medium text-[#374151]"
              >
                Continue Reviewing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Confirm Final Submit"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
