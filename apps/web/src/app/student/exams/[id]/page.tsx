"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface StudentExamInfo {
  id: string;
  title: string;
  exam_type: string;
  instructions: string;
  course_name: string;
  subject_name: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  cap_at_close_time: boolean;
  max_marks: string;
  passing_marks: string;
  max_attempts: number;
  negative_marking_enabled: boolean;
  derived_window_state: string;
  question_count: number;
  server_now: string;
  student_attempts_used: number;
  active_attempt_id: string | null;
  accommodation_extra_minutes: number;
}

export default function StudentExamInstructionsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [exam, setExam] = useState<StudentExamInfo | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: StudentExamInfo }>(
          `/api/v1/institutes/current/assessments/exams/${params.id}`,
        );
        if (active) setExam(res.data);
      } catch (err) {
        if (active) setError(err instanceof ApiClientError ? err.message : "Unable to load examination instructions.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.id]);

  const handleStart = async () => {
    setStarting(true);
    setError("");
    try {
      const res = await apiRequest<{ data: { id: string } }>(
        `/api/v1/institutes/current/assessments/exams/${params.id}/start`,
        { method: "POST" },
      );
      router.push(`/student/exams/attempts/${res.data.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not start examination attempt.");
      setStarting(false);
    }
  };

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[{ label: "Learn", href: "/student/learn" }, { label: exam?.title || "Instructions" }]}
        title={exam?.title || "Examination Instructions"}
        description="Review timing, scoring rules, and integrity disclosures before starting your server-timed attempt."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      {loading || !exam ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="mx-auto max-w-3xl space-y-5">
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-3">
              <div>
                <p className="text-xs font-medium text-[#717680]">
                  {exam.course_name} · {exam.subject_name}
                </p>
                <h2 className="text-lg font-semibold text-[#14171A]">{exam.title}</h2>
              </div>
              <StatusBadge label={exam.derived_window_state} />
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
                <p className="text-[#717680]">Effective Duration</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#14171A]">
                  {exam.duration_minutes + exam.accommodation_extra_minutes} min
                </p>
                {exam.accommodation_extra_minutes > 0 ? (
                  <p className="text-[11px] font-medium text-[#1B439B]">
                    Includes +{exam.accommodation_extra_minutes}m approved accommodation
                  </p>
                ) : null}
              </div>
              <div className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
                <p className="text-[#717680]">Questions &amp; Marks</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#14171A]">
                  {exam.question_count} Qs · {exam.max_marks} marks
                </p>
                <p className="text-[11px] text-[#717680]">Passing: {exam.passing_marks} marks</p>
              </div>
              <div className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
                <p className="text-[#717680]">Negative Marking &amp; Attempts</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-[#14171A]">
                  {exam.negative_marking_enabled ? "Negative marking ON" : "No negative marking"}
                </p>
                <p className="text-[11px] text-[#717680]">
                  Used {exam.student_attempts_used} of {exam.max_attempts} attempt(s)
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm text-[#374151]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                Examination Rules &amp; Integrity Disclosure
              </h3>
              <p>{exam.instructions || "Answer every question carefully within the allotted time."}</p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[#525866]">
                <li>The server clock is the sole authority for start time and submission deadlines.</li>
                <li>Your answers autosave incrementally and survive temporary connection drops before the deadline.</li>
                <li>
                  No camera surveillance, microphone recording, gaze tracking, or automated AI disqualification is
                  active during this examination.
                </li>
                <li>Once submitted, answers lock read-only and results appear after authorized publication.</li>
              </ul>
            </div>

            <div className="border-t border-[#E6E5E0] pt-4 space-y-3">
              <label className="flex items-start gap-2.5 text-xs font-medium text-[#14171A]">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                I have read the timing, autosave, and scoring rules and am ready to begin my timed attempt.
              </label>

              <button
                type="button"
                disabled={!confirmed || starting}
                onClick={handleStart}
                className="rounded-lg bg-[#1B439B] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-50"
              >
                {starting
                  ? "Starting Server-Timed Attempt..."
                  : exam.active_attempt_id
                    ? "Resume Active Examination →"
                    : "Start Timed Examination →"}
              </button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
