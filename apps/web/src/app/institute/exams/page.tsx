"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface ExamRow {
  id: string;
  title: string;
  exam_type: string;
  branch_code: string;
  course_name: string;
  subject_name: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  max_marks: string;
  passing_marks: string;
  max_attempts: number;
  negative_marking_enabled: boolean;
  status: string;
  derived_window_state: string;
  published_version_number: number;
  attempt_count: number;
  pending_manual_grading_count: number;
}

interface QuestionOpt {
  id: string;
  question_type: string;
  latest_version: { id: string; prompt_text: string; default_marks: string } | null;
}

interface BatchOpt {
  id: string;
  name: string;
  branch: string;
  course: string;
}
interface SubjectOpt {
  id: string;
  name: string;
}

export default function ExaminationsBuilderPage() {
  const { me } = useAuth();
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [questions, setQuestions] = useState<QuestionOpt[]>([]);
  const [batches, setBatches] = useState<BatchOpt[]>([]);
  const [subjects, setSubjects] = useState<SubjectOpt[]>([]);
  const [showBuilder, setShowBuilder] = useState(false);

  const [title, setTitle] = useState("");
  const [examType, setExamType] = useState("CHAPTER_TEST");
  const [batchId, setBatchId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [duration, setDuration] = useState("30");
  const [passingMarks, setPassingMarks] = useState("4.00");
  const [negMarking, setNegMarking] = useState(false);
  const [selectedQvIds, setSelectedQvIds] = useState<string[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [exRes, qRes, bRes, sRes] = await Promise.all([
        apiRequest<{ data: ExamRow[] }>("/api/v1/institutes/current/assessments/exams"),
        apiRequest<{ data: QuestionOpt[] }>("/api/v1/institutes/current/assessments/questions").catch(() => ({
          data: [] as QuestionOpt[],
        })),
        apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
          () => ({ data: [] as BatchOpt[] }),
        ),
        apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
          () => ({ data: [] as SubjectOpt[] }),
        ),
      ]);
      setExams(exRes.data);
      setQuestions(qRes.data);
      setBatches(bRes.data);
      setSubjects(sRes.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Could not load examinations." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [exRes, qRes, bRes, sRes] = await Promise.all([
          apiRequest<{ data: ExamRow[] }>("/api/v1/institutes/current/assessments/exams"),
          apiRequest<{ data: QuestionOpt[] }>("/api/v1/institutes/current/assessments/questions").catch(() => ({
            data: [] as QuestionOpt[],
          })),
          apiRequest<PaginatedResponse<BatchOpt>>("/api/v1/institutes/current/academics/batches?page_size=50").catch(
            () => ({ data: [] as BatchOpt[] }),
          ),
          apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
            () => ({ data: [] as SubjectOpt[] }),
          ),
        ]);
        if (!active) return;
        setExams(exRes.data);
        setQuestions(qRes.data);
        setBatches(bRes.data);
        setSubjects(sRes.data);
        if (bRes.data[0]) setBatchId(bRes.data[0].id);
        if (sRes.data[0]) setSubjectId(sRes.data[0].id);
        const firstTwo = qRes.data
          .map((q) => q.latest_version?.id)
          .filter((x): x is string => Boolean(x))
          .slice(0, 2);
        setSelectedQvIds(firstTwo);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Could not load examinations." },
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

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenBatch = batches.find((b) => b.id === batchId);
    if (!chosenBatch || selectedQvIds.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const now = Date.now();
      await apiRequest("/api/v1/institutes/current/assessments/exams", {
        method: "POST",
        body: {
          branch_id: chosenBatch.branch,
          course_id: chosenBatch.course,
          subject_id: subjectId,
          title,
          exam_type: examType,
          opens_at: new Date(now - 60_000).toISOString(),
          closes_at: new Date(now + 48 * 3600_000).toISOString(),
          duration_minutes: Number(duration),
          passing_marks: passingMarks,
          negative_marking_enabled: negMarking,
          batch_ids: [batchId],
          items: selectedQvIds.map((qvid, idx) => ({ question_version_id: qvid, display_order: idx + 1 })),
        },
      });
      setTitle("");
      setShowBuilder(false);
      setNotice("Examination created in DRAFT state. Publish it to freeze an immutable ExamVersion.");
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Could not create exam." });
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (examId: string) => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/assessments/exams/${examId}/publish`, { method: "POST" });
      setNotice("Examination frozen into an immutable ExamVersion and published to eligible batches.");
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Publish failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Learning", href: "/institute/learning" }, { label: "Examinations" }]}
        title="Examinations & Conventional Assessment Builder"
        description="Assemble frozen-version timed assessments with server-authoritative deadlines, accommodations, and manual descriptive grading. Zero invasive camera or AI proctoring."
        action={
          <button
            type="button"
            onClick={() => setShowBuilder((s) => !s)}
            className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
          >
            {showBuilder ? "Close Builder" : "+ Build Examination"}
          </button>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={loadAll} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {showBuilder ? (
        <form onSubmit={handleCreateExam} className="mb-6 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#14171A]">Assemble New Examination Draft</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151]">Examination Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Physics Quiz — Laws of Motion"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Assessment Type</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="PRACTICE_QUIZ">Practice Quiz</option>
                <option value="CLASS_TEST">Class Test</option>
                <option value="CHAPTER_TEST">Chapter Test</option>
                <option value="UNIT_TEST">Unit Test</option>
                <option value="MOCK_EXAM">Mock Examination</option>
                <option value="FORMAL_ASSESSMENT">Formal Assessment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Eligible Batch</label>
              <select
                required
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Subject</label>
              <select
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#374151]">Duration (min)</label>
                <input
                  type="number"
                  min={1}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">Pass Marks</label>
                <input
                  value={passingMarks}
                  onChange={(e) => setPassingMarks(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 font-mono text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[#374151]">
              Select Question Versions ({selectedQvIds.length} selected)
            </p>
            <div className="max-h-48 overflow-y-auto divide-y divide-[#E6E5E0] rounded-lg border border-[#D8D7D1]">
              {questions.map((q) => {
                const qvid = q.latest_version?.id;
                if (!qvid) return null;
                const checked = selectedQvIds.includes(qvid);
                return (
                  <label key={q.id} className="flex items-start gap-2.5 px-3 py-2 text-xs hover:bg-[#FBFAF8]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedQvIds((prev) =>
                          e.target.checked ? [...prev, qvid] : prev.filter((x) => x !== qvid),
                        )
                      }
                      className="mt-0.5"
                    />
                    <span className="flex-1 text-[#14171A]">
                      <strong className="font-mono text-[#1B439B]">[{q.question_type}]</strong>{" "}
                      {q.latest_version?.prompt_text}
                    </span>
                    <span className="font-mono text-[#717680]">{q.latest_version?.default_marks}m</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-[#374151]">
              <input type="checkbox" checked={negMarking} onChange={(e) => setNegMarking(e.target.checked)} />
              Enable negative marking on incorrect objective selections
            </label>
            <button
              type="submit"
              disabled={busy || selectedQvIds.length === 0}
              className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A] disabled:opacity-50"
            >
              Create Exam Draft
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : exams.length === 0 ? (
        <EmptyState
          title="No examinations created yet"
          description="Use Build Examination to assemble questions from your question bank."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
            <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
              <tr>
                <th className="px-4 py-2.5">Examination</th>
                <th className="px-4 py-2.5">Subject / Window</th>
                <th className="px-4 py-2.5 text-right">Duration &amp; Marks</th>
                <th className="px-4 py-2.5 text-right">Attempts</th>
                <th className="px-4 py-2.5">State</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E5E0]">
              {exams.map((ex) => (
                <tr key={ex.id} className="hover:bg-[#FBFAF8]">
                  <td className="px-4 py-3">
                    <Link href={`/institute/exams/${ex.id}`} className="font-medium text-[#14171A] hover:text-[#1B439B]">
                      {ex.title}
                    </Link>
                    <p className="text-xs text-[#717680]">
                      {ex.exam_type} · {ex.course_name} · v{ex.published_version_number}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium text-[#14171A]">{ex.subject_name}</p>
                    <p className="font-mono text-[#717680]">
                      Closes {new Date(ex.closes_at).toLocaleDateString()}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {ex.duration_minutes}m · {ex.max_marks} marks
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {ex.attempt_count}{" "}
                    {ex.pending_manual_grading_count > 0 ? (
                      <span className="text-[#92400E]">({ex.pending_manual_grading_count} pending)</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={ex.derived_window_state} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      {ex.status === "DRAFT" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePublish(ex.id)}
                          className="rounded bg-[#1B439B] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Publish v1
                        </button>
                      ) : null}
                      <Link
                        href={`/institute/exams/${ex.id}`}
                        className="rounded-lg border border-[#D8D7D1] px-2.5 py-1 text-xs font-medium text-[#14171A]"
                      >
                        Details
                      </Link>
                      <Link
                        href={`/institute/exams/${ex.id}/grading`}
                        className="rounded bg-[#14171A] px-2.5 py-1 text-xs font-medium text-white"
                      >
                        Grading
                      </Link>
                    </div>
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
