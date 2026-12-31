"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface ExamDetail {
  id: string;
  title: string;
  exam_type: string;
  instructions: string;
  subject_name: string;
  course_name: string;
  duration_minutes: number;
  max_marks: string;
  passing_marks: string;
  max_attempts: number;
  negative_marking_enabled: boolean;
  release_answer_key_after_publish: boolean;
  status: string;
  derived_window_state: string;
  published_version_number: number;
  target_batches: Array<{ batch_id: string; batch_name: string }>;
  draft_items: Array<{
    id: string;
    question_type: string;
    prompt_text: string;
    version_number: number;
    marks: string;
    negative_marks: string;
  }>;
  versions: Array<{
    id: string;
    version_number: number;
    max_marks_snapshot: string;
    duration_minutes_snapshot: number;
    item_count: number;
    created_at: string;
  }>;
}

interface AccommodationRow {
  id: string;
  student_profile_id: string;
  student_name: string;
  admission_number: string;
  extra_minutes: number;
  reason: string;
}

export default function ExamDetailPage() {
  const params = useParams<{ id: string }>();
  const { me } = useAuth();
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [accommodations, setAccommodations] = useState<AccommodationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [exR, accR] = await Promise.all([
        apiRequest<{ data: ExamDetail }>(`/api/v1/institutes/current/assessments/exams/${params.id}`),
        apiRequest<{ data: AccommodationRow[] }>(
          `/api/v1/institutes/current/assessments/exams/${params.id}/accommodations`,
        ).catch(() => ({ data: [] as AccommodationRow[] })),
      ]);
      setExam(exR.data);
      setAccommodations(accR.data);
      setError("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not load exam detail.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [exR, accR] = await Promise.all([
          apiRequest<{ data: ExamDetail }>(`/api/v1/institutes/current/assessments/exams/${params.id}`),
          apiRequest<{ data: AccommodationRow[] }>(
            `/api/v1/institutes/current/assessments/exams/${params.id}/accommodations`,
          ).catch(() => ({ data: [] as AccommodationRow[] })),
        ]);
        if (!active) return;
        setExam(exR.data);
        setAccommodations(accR.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Could not load exam detail.");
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

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: "Examinations", href: "/institute/exams" },
          { label: exam?.title || "Exam Detail" },
        ]}
        title={exam?.title || "Examination Detail"}
        description="Frozen ExamVersion snapshots guarantee that subsequent question bank edits never mutate active or completed student attempts."
        action={
          exam ? (
            <div className="flex gap-2">
              <Link
                href={`/institute/exams/${exam.id}/grading`}
                className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
              >
                Open Grading Queue
              </Link>
              <Link
                href="/institute/results"
                className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A]"
              >
                Result Publication
              </Link>
            </div>
          ) : null
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={load} />
        </div>
      ) : null}

      {loading || !exam ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-5">
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#14171A]">
                  Exam Blueprint Items ({exam.draft_items.length})
                </h2>
                <StatusBadge label={exam.derived_window_state} />
              </div>
              <div className="divide-y divide-[#E6E5E0]">
                {exam.draft_items.map((it, idx) => (
                  <div key={it.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-xs font-mono text-[#1B439B]">
                        Q{idx + 1} · {it.question_type} · QuestionVersion v{it.version_number}
                      </p>
                      <p className="mt-0.5 text-sm text-[#14171A]">{it.prompt_text}</p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-[#525866]">
                      +{it.marks} / -{it.negative_marks}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">
                Accessibility Extra-Time Accommodations ({accommodations.length})
              </h2>
              {accommodations.length === 0 ? (
                <p className="text-xs text-[#717680]">No per-student extra-time accommodations granted for this exam.</p>
              ) : (
                <div className="overflow-x-auto ed-scrollbar">
                  <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                    <thead className="bg-[#FBFAF8] uppercase text-[#525866]">
                      <tr>
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2">Admission #</th>
                        <th className="px-3 py-2 text-right">Extra Time</th>
                        <th className="px-3 py-2">Approved Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E5E0]">
                      {accommodations.map((a) => (
                        <tr key={a.id}>
                          <td className="px-3 py-2 font-medium text-[#14171A]">{a.student_name}</td>
                          <td className="px-3 py-2 font-mono">{a.admission_number}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[#1B439B]">
                            +{a.extra_minutes} min
                          </td>
                          <td className="px-3 py-2 text-[#525866]">{a.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-4">
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-2.5 text-xs">
              <h2 className="text-sm font-semibold text-[#14171A]">Scoring &amp; Policy Rules</h2>
              <div className="flex justify-between">
                <span className="text-[#717680]">Subject / Course</span>
                <span className="font-medium text-[#14171A]">{exam.subject_name} · {exam.course_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#717680]">Duration</span>
                <span className="font-mono">{exam.duration_minutes} minutes</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#717680]">Max / Pass Marks</span>
                <span className="font-mono">{exam.max_marks} / {exam.passing_marks}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#717680]">Max Attempts</span>
                <span className="font-mono">{exam.max_attempts}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#717680]">Negative Marking</span>
                <span className="font-mono">{exam.negative_marking_enabled ? "Enabled" : "Disabled"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#717680]">Target Batches</span>
                <span className="font-medium">{exam.target_batches.map((b) => b.batch_name).join(", ")}</span>
              </div>
            </section>

            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-2.5">
              <h2 className="text-sm font-semibold text-[#14171A]">
                Immutable Exam Versions ({exam.versions.length})
              </h2>
              {exam.versions.map((v) => (
                <div key={v.id} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3 text-xs">
                  <div className="flex justify-between font-mono font-semibold text-[#1B439B]">
                    <span>Frozen Version v{v.version_number}</span>
                    <span>{v.item_count} items</span>
                  </div>
                  <p className="mt-1 text-[#525866]">
                    {v.duration_minutes_snapshot}m · {v.max_marks_snapshot} max marks
                  </p>
                </div>
              ))}
            </section>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
