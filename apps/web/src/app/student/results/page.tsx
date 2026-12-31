"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface ProgressPayload {
  assessment_count: number;
  total_published_records: number;
  average_percentage: string | null;
  subject_performance: Array<{ subject_name: string; assessment_count: number; average_percentage: string }>;
  homework_summary: { total: number; submitted: number; graded: number };
  published_results: Array<{
    id: string;
    exam_title: string;
    subject_name: string;
    max_marks: string;
    obtained_marks: string | null;
    percentage: string | null;
    grade_label: string;
    outcome: string;
    approved_feedback: string;
    publication_version: number;
    published_at: string | null;
    revision_count: number;
  }>;
}

export default function StudentResultsAndProgressPage() {
  const [progress, setProgress] = useState<ProgressPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: ProgressPayload }>(
          "/api/v1/institutes/current/assessments/my/progress",
        );
        if (active) setProgress(res.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load published results.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[{ label: "Learn", href: "/student/learn" }, { label: "Results & Progress" }]}
        title="Published Results & Academic Progress"
        description="Shows strictly authorized, published examination marks and homework completion across your enrolled subjects."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {loading || !progress ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Published Mean Score</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1B439B]">
                {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
              </p>
              <p className="mt-0.5 text-xs text-[#717680]">
                Across {progress.assessment_count} scored published exam(s)
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Homework Completion</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#14171A]">
                {progress.homework_summary.submitted} / {progress.homework_summary.total}
              </p>
              <p className="mt-0.5 text-xs text-[#717680]">
                {progress.homework_summary.graded} graded with published feedback
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
              <p className="text-xs text-[#717680]">Subjects Evaluated</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#14171A]">
                {progress.subject_performance.length}
              </p>
              <p className="mt-0.5 text-xs text-[#717680]">
                {progress.subject_performance.map((s) => `${s.subject_name}: ${s.average_percentage}%`).join(" · ") || "None yet"}
              </p>
            </div>
          </div>

          {progress.published_results.length === 0 ? (
            <EmptyState
              title="No published results yet"
              description="Draft grading remains hidden until an authorized institute reviewer publishes results."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FBFAF8] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-2.5">Examination</th>
                    <th className="px-4 py-2.5">Subject</th>
                    <th className="px-4 py-2.5 text-right">Marks &amp; %</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {progress.published_results.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#14171A]">{r.exam_title}</p>
                        {r.revision_count > 0 ? (
                          <span className="text-[11px] font-medium text-[#92400E]">
                            Amended ({r.revision_count} audited revision)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#525866]">{r.subject_name}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {r.obtained_marks !== null ? `${r.obtained_marks}/${r.max_marks} (${r.percentage}%)` : "—"}{" "}
                        <strong className="text-[#1B439B]">{r.grade_label}</strong>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={r.outcome} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/student/results/${r.id}`}
                          className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
                        >
                          View Breakdown →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
