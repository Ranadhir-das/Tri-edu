"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface StudentResultDetail {
  id: string;
  exam_title: string;
  subject_name: string;
  student_name: string;
  outcome: string;
  max_marks: string;
  obtained_marks: string | null;
  percentage: string | null;
  grade_label: string;
  approved_feedback: string;
  publication_version: number;
  published_at: string | null;
  revisions: Array<{
    id: string;
    revision_version: number;
    previous_marks: string | null;
    revised_marks: string;
    reason: string;
    created_at: string;
  }>;
  question_review: Array<{
    version_item_id: string;
    question_type: string;
    prompt_text: string;
    max_marks: string;
    final_marks_awarded: string | null;
    grading_explanation: string;
    explanation?: string;
  }>;
}

export default function StudentResultDetailPage() {
  const params = useParams<{ resultId: string }>();
  const [result, setResult] = useState<StudentResultDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: StudentResultDetail }>(
          `/api/v1/institutes/current/assessments/my/results/${params.resultId}`,
        );
        if (active) setResult(res.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load result detail.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.resultId]);

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[
          { label: "Results", href: "/student/results" },
          { label: result?.exam_title || "Result Breakdown" },
        ]}
        title={result?.exam_title || "Published Result Detail"}
        description="Official published mark breakdown, approved faculty feedback, and audited amendment history."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {loading || !result ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#717680]">
                  {result.subject_name} · Publication v{result.publication_version}
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold text-[#14171A]">
                  {result.obtained_marks ?? "—"} / {result.max_marks}{" "}
                  <span className="text-lg text-[#1B439B]">
                    ({result.percentage ?? "—"}% · Grade {result.grade_label || "—"})
                  </span>
                </p>
              </div>
              <StatusBadge label={result.outcome} />
            </div>

            {result.approved_feedback ? (
              <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-sm text-[#166534]">
                <strong>Approved Feedback:</strong> {result.approved_feedback}
              </div>
            ) : null}

            {result.revisions.length > 0 ? (
              <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-[#92400E]">
                  Audited Result Revision History ({result.revisions.length})
                </p>
                {result.revisions.map((rev) => (
                  <p key={rev.id} className="text-xs text-[#78350F]">
                    Revision v{rev.revision_version}: {rev.previous_marks} →{" "}
                    <strong className="font-mono">{rev.revised_marks}</strong> — {rev.reason}
                  </p>
                ))}
              </div>
            ) : null}
          </section>

          {result.question_review.length > 0 ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Question-Level Score Breakdown</h2>
              <div className="divide-y divide-[#E6E5E0]">
                {result.question_review.map((q, idx) => (
                  <div key={q.version_item_id} className="py-3 space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-mono font-semibold text-[#1B439B]">
                        Q{idx + 1} · {q.question_type}
                      </span>
                      <span className="font-mono font-semibold text-[#14171A]">
                        {q.final_marks_awarded ?? "0.00"} / {q.max_marks}
                      </span>
                    </div>
                    <p className="text-sm text-[#14171A]">{q.prompt_text}</p>
                    <p className="text-xs text-[#525866]">{q.grading_explanation}</p>
                    {q.explanation ? (
                      <p className="text-xs text-[#1B439B]">
                        <strong>Authorized Solution Note:</strong> {q.explanation}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}
