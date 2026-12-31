"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface RevisionRow {
  id: string;
  revision_version: number;
  previous_marks: string | null;
  revised_marks: string;
  reason: string;
  amended_by_email: string;
  created_at: string;
}

interface ResultRow {
  id: string;
  exam_id: string;
  exam_title: string;
  subject_name: string;
  student_name: string;
  admission_number: string;
  result_status: string;
  outcome: string;
  max_marks: string;
  obtained_marks: string | null;
  percentage: string | null;
  grade_label: string;
  approved_feedback: string;
  publication_version: number;
  published_at: string | null;
  revisions: RevisionRow[];
}

interface ExamOpt {
  id: string;
  title: string;
  status: string;
  pending_manual_grading_count: number;
}

export default function ResultsPublicationPage() {
  const { me, hasPermission } = useAuth();
  const [results, setResults] = useState<ResultRow[]>([]);
  const [exams, setExams] = useState<ExamOpt[]>([]);
  const [amendingId, setAmendingId] = useState<string | null>(null);
  const [revisedMarks, setRevisedMarks] = useState("");
  const [amendReason, setAmendReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [resR, exR] = await Promise.all([
        apiRequest<{ data: ResultRow[] }>("/api/v1/institutes/current/assessments/results"),
        apiRequest<{ data: ExamOpt[] }>("/api/v1/institutes/current/assessments/exams").catch(() => ({
          data: [] as ExamOpt[],
        })),
      ]);
      setResults(resR.data);
      setExams(exR.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Could not load exam results." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [resR, exR] = await Promise.all([
          apiRequest<{ data: ResultRow[] }>("/api/v1/institutes/current/assessments/results"),
          apiRequest<{ data: ExamOpt[] }>("/api/v1/institutes/current/assessments/exams").catch(() => ({
            data: [] as ExamOpt[],
          })),
        ]);
        if (!active) return;
        setResults(resR.data);
        setExams(exR.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Could not load exam results." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const surface =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT"
      ? "teacher"
      : "institute";

  if (error?.status === 403) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const canPublish = hasPermission("assessments.result.publish");

  const handlePublishExamResults = async (examId: string) => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: { published_count: number; publication_version: number } }>(
        `/api/v1/institutes/current/assessments/exams/${examId}/publish-results`,
        { method: "POST", body: { notes: "Authorized publication from Results console." } },
      );
      setNotice(
        `Published ${res.data.published_count} result record(s) (Publication v${res.data.publication_version}) and queued student/guardian notifications.`,
      );
      await load();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Publication failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleAmend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendingId) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assessments/results/${amendingId}/amend`, {
        method: "POST",
        body: { revised_marks: revisedMarks, reason: amendReason },
      });
      setAmendingId(null);
      setRevisedMarks("");
      setAmendReason("");
      setNotice("Published result amended with immutable ResultRevision history preserved.");
      await load();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Amendment failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Learning", href: "/institute/learning" }, { label: "Results & Amendments" }]}
        title="Controlled Result Publication & Audited Amendments"
        description="Unpublished draft results remain strictly inaccessible to students and guardians. Publishing and amending results require explicit assessments.result.publish authorization."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {/* Exam Publication Controls */}
      <section className="mb-6 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#14171A]">Examination Publication Status</h2>
          {!canPublish ? (
            <span className="rounded bg-[#FFFBEB] px-2.5 py-1 text-xs font-medium text-[#92400E]">
              Read-only grading review — assessments.result.publish required to publish
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3">
          {exams.map((ex) => (
            <div key={ex.id} className="flex items-center gap-3 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] px-3 py-2 text-xs">
              <div>
                <p className="font-medium text-[#14171A]">{ex.title}</p>
                <p className="text-[#717680]">
                  {ex.status} · {ex.pending_manual_grading_count} pending descriptive
                </p>
              </div>
              {canPublish && ex.status !== "DRAFT" ? (
                <button
                  type="button"
                  disabled={busy || ex.pending_manual_grading_count > 0}
                  onClick={() => handlePublishExamResults(ex.id)}
                  className="rounded bg-[#1B439B] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#15357A] disabled:opacity-50"
                >
                  {ex.status === "RESULTS_PUBLISHED" ? "Re-Publish" : "Publish Results"}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Audited Amendment Form */}
      {amendingId && canPublish ? (
        <form onSubmit={handleAmend} className="mb-6 rounded-lg border border-[#F59E0B] bg-[#FFFBEB] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#92400E]">Audited Result Amendment (Append-Only Revision)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[#374151]">Revised Obtained Marks</label>
              <input
                required
                type="number"
                step="0.25"
                min="0"
                value={revisedMarks}
                onChange={(e) => setRevisedMarks(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151]">Mandatory Audit Reason</label>
              <input
                required
                value={amendReason}
                onChange={(e) => setAmendReason(e.target.value)}
                placeholder="e.g. Re-evaluation granted +1.0 mark on Q4 proof"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-xl bg-[#B45309] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#92400E]">
              Commit Audited Amendment
            </button>
            <button
              type="button"
              onClick={() => setAmendingId(null)}
              className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-1.5 text-xs"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : results.length === 0 ? (
        <EmptyState
          title="No examination results recorded yet"
          description="Submitted attempts generate DRAFT results ready for review and controlled publication."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
            <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
              <tr>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Examination</th>
                <th className="px-4 py-2.5 text-right">Score</th>
                <th className="px-4 py-2.5">Outcome</th>
                <th className="px-4 py-2.5">Status / Revisions</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E5E0]">
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#14171A]">{r.student_name}</p>
                    <p className="font-mono text-xs text-[#717680]">{r.admission_number}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium text-[#14171A]">{r.exam_title}</p>
                    <p className="text-[#717680]">{r.subject_name}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {r.obtained_marks !== null ? `${r.obtained_marks} / ${r.max_marks} (${r.percentage}%)` : "—"}
                    {r.grade_label ? <span className="ml-1.5 font-semibold text-[#1B439B]">{r.grade_label}</span> : null}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={r.outcome} />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <StatusBadge label={r.result_status} />
                    {r.revisions.length > 0 ? (
                      <div className="mt-1 space-y-0.5 text-[11px] text-[#525866]">
                        {r.revisions.map((rev) => (
                          <p key={rev.id}>
                            Rev v{rev.revision_version}: {rev.previous_marks} → <strong>{rev.revised_marks}</strong> ({rev.reason})
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canPublish && r.result_status === "PUBLISHED" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAmendingId(r.id);
                          setRevisedMarks(r.obtained_marks ?? "");
                          setAmendReason("");
                        }}
                        className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#14171A] hover:border-[#92400E]"
                      >
                        Amend
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
