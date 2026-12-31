"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface QuestionBankRow {
  id: string;
  subject_id: string;
  subject_name: string;
  course_name: string | null;
  name: string;
  description: string;
  question_count: number;
}

interface QuestionVersionRow {
  id: string;
  version_number: number;
  prompt_text: string;
  options_json: Array<{ id: string; text: string }>;
  correct_answer_json: Record<string, unknown>;
  explanation: string;
  grading_rubric: string;
  default_marks: string;
  negative_marks: string;
  multi_select_rule: string;
  numeric_tolerance: string;
}

interface QuestionRow {
  id: string;
  bank_id: string;
  bank_name: string;
  subject_name: string;
  chapter: string;
  topic: string;
  question_type: string;
  difficulty: string;
  current_version_number: number;
  status: string;
  latest_version: QuestionVersionRow | null;
  versions: QuestionVersionRow[];
}

interface SubjectOpt {
  id: string;
  code: string;
  name: string;
}

export default function QuestionBankPage() {
  const { me } = useAuth();
  const [banks, setBanks] = useState<QuestionBankRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectOpt[]>([]);
  const [selectedBankId, setSelectedBankId] = useState("");
  const [showNewQuestion, setShowNewQuestion] = useState(false);
  const [showNewBank, setShowNewBank] = useState(false);

  // New bank state
  const [bankName, setBankName] = useState("");
  const [bankSubjectId, setBankSubjectId] = useState("");

  // Multi-type question authoring state
  const [qBankId, setQBankId] = useState("");
  const [qType, setQType] = useState("SINGLE_CHOICE");
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [chapter, setChapter] = useState("");
  const [promptText, setPromptText] = useState("");
  const [opt1, setOpt1] = useState("");
  const [opt2, setOpt2] = useState("");
  const [opt3, setOpt3] = useState("");
  const [opt4, setOpt4] = useState("");
  const [correctIdx, setCorrectIdx] = useState("1");
  const [multiCorrect, setMultiCorrect] = useState<string[]>(["1", "2"]);
  const [multiRule, setMultiRule] = useState("PARTIAL_PROPORTIONAL");
  const [numericVal, setNumericVal] = useState("");
  const [numericTol, setNumericTol] = useState("0.0500");
  const [rubric, setRubric] = useState("");
  const [explanation, setExplanation] = useState("");
  const [defaultMarks, setDefaultMarks] = useState("4.00");
  const [negMarks, setNegMarks] = useState("1.00");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [bkRes, qRes, sRes] = await Promise.all([
        apiRequest<{ data: QuestionBankRow[] }>("/api/v1/institutes/current/assessments/banks"),
        apiRequest<{ data: QuestionRow[] }>("/api/v1/institutes/current/assessments/questions"),
        apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
          () => ({ data: [] as SubjectOpt[] }),
        ),
      ]);
      setBanks(bkRes.data);
      setQuestions(qRes.data);
      setSubjects(sRes.data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Could not load question banks." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [bkRes, qRes, sRes] = await Promise.all([
          apiRequest<{ data: QuestionBankRow[] }>("/api/v1/institutes/current/assessments/banks"),
          apiRequest<{ data: QuestionRow[] }>("/api/v1/institutes/current/assessments/questions"),
          apiRequest<PaginatedResponse<SubjectOpt>>("/api/v1/institutes/current/academics/subjects?page_size=50").catch(
            () => ({ data: [] as SubjectOpt[] }),
          ),
        ]);
        if (!active) return;
        setBanks(bkRes.data);
        setQuestions(qRes.data);
        setSubjects(sRes.data);
        if (bkRes.data[0]) setQBankId(bkRes.data[0].id);
        if (sRes.data[0]) setBankSubjectId(sRes.data[0].id);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Could not load question banks." },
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

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: QuestionBankRow }>("/api/v1/institutes/current/assessments/banks", {
        method: "POST",
        body: { subject_id: bankSubjectId, name: bankName },
      });
      setBankName("");
      setShowNewBank(false);
      setQBankId(res.data.id);
      setNotice(`Question bank '${res.data.name}' created.`);
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Could not create question bank." });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      let options: Array<{ id: string; text: string }> = [];
      let correct_answer: Record<string, unknown> = {};

      if (qType === "SINGLE_CHOICE" || qType === "MULTI_SELECT") {
        const rawOpts = [opt1, opt2, opt3, opt4]
          .map((t, i) => ({ id: `opt-${i + 1}`, text: t.trim() }))
          .filter((o) => o.text.length > 0);
        options = rawOpts;
        correct_answer = {
          correct_option_ids:
            qType === "SINGLE_CHOICE"
              ? [`opt-${correctIdx}`]
              : multiCorrect.map((i) => `opt-${i}`),
        };
      } else if (qType === "TRUE_FALSE") {
        options = [
          { id: "tf-t", text: "True" },
          { id: "tf-f", text: "False" },
        ];
        correct_answer = { correct_option_ids: [correctIdx === "2" ? "tf-f" : "tf-t"] };
      } else if (qType === "NUMERIC") {
        correct_answer = { numeric_value: numericVal };
      } else {
        correct_answer = { reference_answer: rubric };
      }

      await apiRequest("/api/v1/institutes/current/assessments/questions", {
        method: "POST",
        body: {
          bank_id: qBankId,
          question_type: qType,
          difficulty,
          chapter,
          prompt_text: promptText,
          options,
          correct_answer,
          explanation,
          grading_rubric: rubric,
          default_marks: defaultMarks,
          negative_marks: negMarks,
          multi_select_rule: multiRule,
          numeric_tolerance: numericTol,
        },
      });
      setPromptText("");
      setOpt1("");
      setOpt2("");
      setOpt3("");
      setOpt4("");
      setShowNewQuestion(false);
      setNotice("Immutable QuestionVersion v1 created in question bank (strictly staff-only answer key).");
      await loadAll();
    } catch (err) {
      setError({ message: err instanceof ApiClientError ? err.message : "Failed to save question." });
    } finally {
      setBusy(false);
    }
  };

  const filteredQuestions = selectedBankId
    ? questions.filter((q) => q.bank_id === selectedBankId)
    : questions;

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Learning", href: "/institute/learning" }, { label: "Question Bank" }]}
        title="Question Bank & Versioned Item Repository"
        description="Author immutable conventional questions across 6 formats. Editing a question appends a new QuestionVersion without altering already-published examinations. Answer keys never serialize to student APIs."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowNewBank((s) => !s)}
              className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
            >
              + New Bank
            </button>
            <button
              type="button"
              onClick={() => setShowNewQuestion((s) => !s)}
              className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
            >
              {showNewQuestion ? "Close Question Editor" : "+ Author Question"}
            </button>
          </div>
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

      {showNewBank ? (
        <form onSubmit={handleCreateBank} className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
          <div>
            <label className="block text-xs font-medium text-[#374151]">Subject</label>
            <select
              required
              value={bankSubjectId}
              onChange={(e) => setBankSubjectId(e.target.value)}
              className="mt-1 rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="w-full flex-1 sm:min-w-[220px]">
            <label className="block text-xs font-medium text-[#374151]">Question Bank Name</label>
            <input
              required
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="e.g. Chemistry — Organic Reaction Mechanisms"
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white"
          >
            Create Bank
          </button>
        </form>
      ) : null}

      {/* Multi-Type Question Authoring Panel */}
      {showNewQuestion ? (
        <form
          onSubmit={handleCreateQuestion}
          className="mb-6 rounded-lg border border-[#1B439B]/40 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#14171A]">Multi-Type Question Authoring Editor</h2>
            <span className="text-[11px] font-medium text-[#1B439B]">Immutable v1 Snapshot</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[#374151]">Bank</label>
              <select
                required
                value={qBankId}
                onChange={(e) => setQBankId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Question Type</label>
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="SINGLE_CHOICE">Single Choice</option>
                <option value="MULTI_SELECT">Multiple Select</option>
                <option value="TRUE_FALSE">True / False</option>
                <option value="NUMERIC">Numeric Answer</option>
                <option value="SHORT_DESCRIPTIVE">Short Descriptive</option>
                <option value="LONG_DESCRIPTIVE">Long Descriptive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-sm"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Chapter / Topic</label>
              <input
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Electrostatics"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151]">Question Prompt</label>
            <textarea
              required
              rows={2}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder="Write the exact question statement..."
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
            />
          </div>

          {qType === "SINGLE_CHOICE" || qType === "MULTI_SELECT" ? (
            <div className="space-y-3 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input required placeholder="Option 1" value={opt1} onChange={(e) => setOpt1(e.target.value)} className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-sm" />
                <input required placeholder="Option 2" value={opt2} onChange={(e) => setOpt2(e.target.value)} className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-sm" />
                <input placeholder="Option 3 (optional)" value={opt3} onChange={(e) => setOpt3(e.target.value)} className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-sm" />
                <input placeholder="Option 4 (optional)" value={opt4} onChange={(e) => setOpt4(e.target.value)} className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-sm" />
              </div>
              {qType === "SINGLE_CHOICE" ? (
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-medium text-[#374151]">Correct Option:</span>
                  {["1", "2", "3", "4"].map((idx) => (
                    <label key={idx} className="inline-flex items-center gap-1">
                      <input type="radio" name="correctOpt" checked={correctIdx === idx} onChange={() => setCorrectIdx(idx)} />
                      Option {idx}
                    </label>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-[#374151]">Correct Options:</span>
                    {["1", "2", "3", "4"].map((idx) => (
                      <label key={idx} className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={multiCorrect.includes(idx)}
                          onChange={(e) =>
                            setMultiCorrect((prev) =>
                              e.target.checked ? [...prev, idx] : prev.filter((x) => x !== idx),
                            )
                          }
                        />
                        Option {idx}
                      </label>
                    ))}
                  </div>
                  <select
                    value={multiRule}
                    onChange={(e) => setMultiRule(e.target.value)}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-2 py-1 text-xs"
                  >
                    <option value="EXACT_MATCH">All-or-Nothing Exact Match</option>
                    <option value="PARTIAL_PROPORTIONAL">Proportional Partial Credit</option>
                  </select>
                </div>
              )}
            </div>
          ) : null}

          {qType === "TRUE_FALSE" ? (
            <div className="flex items-center gap-4 text-xs">
              <span className="font-medium text-[#374151]">Correct Answer:</span>
              <label className="inline-flex items-center gap-1">
                <input type="radio" name="tf" checked={correctIdx === "1"} onChange={() => setCorrectIdx("1")} /> True
              </label>
              <label className="inline-flex items-center gap-1">
                <input type="radio" name="tf" checked={correctIdx === "2"} onChange={() => setCorrectIdx("2")} /> False
              </label>
            </div>
          ) : null}

          {qType === "NUMERIC" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#374151]">Exact Numeric Answer</label>
                <input
                  required
                  value={numericVal}
                  onChange={(e) => setNumericVal(e.target.value)}
                  placeholder="e.g. 9.81"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">Approved Tolerance (±)</label>
                <input
                  value={numericTol}
                  onChange={(e) => setNumericTol(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 font-mono text-sm"
                />
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-[#374151]">Default Marks</label>
              <input
                required
                value={defaultMarks}
                onChange={(e) => setDefaultMarks(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151]">Negative Marks</label>
              <input
                value={negMarks}
                onChange={(e) => setNegMarks(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#374151]">Grading Rubric / Explanation (Staff-Only)</label>
              <input
                value={qType.includes("DESCRIPTIVE") ? rubric : explanation}
                onChange={(e) =>
                  qType.includes("DESCRIPTIVE") ? setRubric(e.target.value) : setExplanation(e.target.value)
                }
                placeholder="Key marking points or solution note..."
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
          >
            Save Question Version v1
          </button>
        </form>
      ) : null}

      {/* Bank Filter Chips */}
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedBankId("")}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
            selectedBankId === ""
              ? "border-[#1B439B] bg-[#EEF3FF] text-[#1B439B]"
              : "border-[#D8D7D1] bg-white text-[#525866]"
          }`}
        >
          All Banks ({questions.length})
        </button>
        {banks.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setSelectedBankId(b.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              selectedBankId === b.id
                ? "border-[#1B439B] bg-[#EEF3FF] text-[#1B439B]"
                : "border-[#D8D7D1] bg-white text-[#525866]"
            }`}
          >
            {b.name} ({b.question_count})
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : filteredQuestions.length === 0 ? (
        <EmptyState
          title="No questions in this bank yet"
          description="Use Author Question to create objective or descriptive items with versioned answer keys."
        />
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((q) => (
            <div key={q.id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label={q.question_type} variant="info" />
                  <StatusBadge label={q.difficulty} />
                  <span className="font-mono text-xs text-[#717680]">
                    v{q.current_version_number} · {q.subject_name}
                    {q.chapter ? ` · ${q.chapter}` : ""}
                  </span>
                </div>
                {q.latest_version ? (
                  <span className="font-mono text-xs font-semibold text-[#1B439B]">
                    +{q.latest_version.default_marks} / -{q.latest_version.negative_marks} marks
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm font-medium text-[#14171A]">{q.latest_version?.prompt_text}</p>
              {q.latest_version && q.latest_version.options_json.length > 0 ? (
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {q.latest_version.options_json.map((o) => {
                    const correctList = (q.latest_version?.correct_answer_json?.correct_option_ids as string[]) || [];
                    const isCorr = correctList.includes(o.id);
                    return (
                      <div
                        key={o.id}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                          isCorr
                            ? "border-[#BBF7D0] bg-[#F0FDF4] font-medium text-[#166534]"
                            : "border-[#E6E5E0] bg-[#FBFAF8] text-[#525866]"
                        }`}
                      >
                        {o.text} {isCorr ? "✓" : ""}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {q.latest_version?.grading_rubric ? (
                <p className="mt-2 text-xs text-[#525866]">
                  <strong>Rubric:</strong> {q.latest_version.grading_rubric}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
