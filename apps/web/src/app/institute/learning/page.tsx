"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface StorageSummary {
  used_bytes: number;
  quota_bytes: number;
  used_pct: number;
  file_count: number;
  quarantined_count: number;
  rejected_count: number;
  storage_backend: string;
  scanner_backend: string;
}

interface ResourceRow {
  id: string;
  title: string;
  subject_name: string;
  resource_type: string;
  status: string;
  current_version_number: number;
}

interface AssignmentRow {
  id: string;
  title: string;
  batch_name: string;
  subject_name: string;
  status: string;
  due_at: string;
  submission_count: number;
}

interface ExamRow {
  id: string;
  title: string;
  subject_name: string;
  status: string;
  derived_window_state: string;
  attempt_count: number;
  pending_manual_grading_count: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function InstituteLearningDashboardPage() {
  const { me, hasPermission } = useAuth();
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [resources, setResources] = useState<ResourceRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [exams, setExams] = useState<ExamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [stRes, resRes, hwRes, exRes] = await Promise.all([
          apiRequest<{ data: StorageSummary }>("/api/v1/institutes/current/content/storage-usage").catch(() => null),
          apiRequest<{ data: ResourceRow[] }>("/api/v1/institutes/current/content/resources"),
          apiRequest<{ data: AssignmentRow[] }>("/api/v1/institutes/current/assignments"),
          apiRequest<{ data: ExamRow[] }>("/api/v1/institutes/current/assessments/exams").catch(() => ({
            data: [] as ExamRow[],
          })),
        ]);
        if (!active) return;
        if (stRes) setStorage(stRes.data);
        setResources(resRes.data);
        setAssignments(hwRes.data);
        setExams(exRes.data);
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load learning operations overview." },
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

  const pendingManualGrading = exams.reduce((acc, e) => acc + (e.pending_manual_grading_count || 0), 0);
  const publishedResources = resources.filter((r) => r.status === "PUBLISHED").length;
  const openExams = exams.filter((e) => e.derived_window_state === "OPEN").length;

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Learning & Assessments" }]}
        title="Learning Operations & Assessments"
        description="Study material library, homework submissions, examinations, and controlled result publication."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/institute/resources"
              className="rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-[#FAF8F3] transition-colors hover:bg-[#1E40AF]"
            >
              Upload Study Material
            </Link>
            <Link
              href="/institute/exams"
              className="rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] transition-colors hover:border-[#1D4ED8]"
            >
              Manage Examinations
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error.message} />
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Horizontal Learning Metrics Ledger */}
          <section className="grid grid-cols-1 divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="border-b border-[#E5E7EB] p-5 sm:border-r lg:border-b-0 lg:border-r-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Published Notes</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#111827]">
                {publishedResources}
                <span className="ml-1.5 text-sm font-normal text-[#6B7280]">/ {resources.length}</span>
              </p>
              <Link href="/institute/resources" className="mt-1.5 inline-block text-xs font-semibold text-[#1D4ED8] hover:underline">
                Resource Library →
              </Link>
            </div>

            <div className="border-b border-[#E5E7EB] p-5 lg:border-b-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Homework</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#111827]">{assignments.length}</p>
              <Link href="/institute/assignments" className="mt-1.5 inline-block text-xs font-semibold text-[#1D4ED8] hover:underline">
                Submission Queue →
              </Link>
            </div>

            <div className="border-b border-[#E5E7EB] p-5 sm:border-r sm:border-b-0 lg:border-r-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Examinations</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#111827]">
                {openExams} Open
                <span className="ml-2 font-sans text-xs font-semibold text-[#9A4D10]">
                  · {pendingManualGrading} to grade
                </span>
              </p>
              <Link href="/institute/exams" className="mt-1.5 inline-block text-xs font-semibold text-[#1D4ED8] hover:underline">
                Assessment Console →
              </Link>
            </div>

            <div className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Private Storage</p>
              {storage ? (
                <>
                  <p className="mt-2 font-mono text-xl font-semibold text-[#111827]">
                    {formatBytes(storage.used_bytes)}
                    <span className="ml-1.5 text-xs font-normal text-[#6B7280]">({storage.file_count} files)</span>
                  </p>
                  <p className="mt-1.5 text-xs text-[#6B7280]">
                    Quarantined: <span className="font-mono font-semibold text-[#9A4D10]">{storage.quarantined_count}</span>
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs text-[#6B7280]">Scoped to administration roles</p>
              )}
            </div>
          </section>

          {storage && storage.quarantined_count > 0 && hasPermission("lms.file.approve_quarantine") ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3D6B5] bg-[#FDF6ED] px-4 py-3.5 text-xs text-[#9A4D10]">
              <div className="flex min-w-0 items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="leading-relaxed">
                  <strong>Quarantine Review Pending:</strong> {storage.quarantined_count} file(s) are held in quarantine
                  (scanner: <code className="font-mono">{storage.scanner_backend}</code>) until audited clearance.
                </span>
              </div>
              <Link
                href="/institute/resources#quarantine"
                className="shrink-0 rounded-lg bg-[#9A4D10] px-3.5 py-1.5 font-medium text-white hover:bg-[#7C3D0C]"
              >
                Review Quarantined Files
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
                <h2 className="text-sm font-semibold text-[#111827]">Recent Homework Assignments</h2>
                <Link href="/institute/assignments" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
                  View all
                </Link>
              </div>
              {assignments.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280]">No homework assignments created yet.</p>
              ) : (
                <div className="divide-y divide-[#ECE8DF]">
                  {assignments.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 hover:bg-[#F9FAFB]">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/institute/assignments/${a.id}`}
                          className="block truncate text-sm font-medium text-[#111827] hover:text-[#1D4ED8]"
                        >
                          {a.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                          {a.subject_name} · {a.batch_name} · Due {new Date(a.due_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-xs text-[#4B5563]">{a.submission_count} sub</span>
                        <StatusBadge label={a.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
                <h2 className="text-sm font-semibold text-[#111827]">Examinations &amp; Grading Pipeline</h2>
                <Link href="/institute/results" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
                  Results →
                </Link>
              </div>
              {exams.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280]">No examinations configured yet.</p>
              ) : (
                <div className="divide-y divide-[#ECE8DF]">
                  {exams.slice(0, 5).map((ex) => (
                    <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 hover:bg-[#F9FAFB]">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/institute/exams/${ex.id}`}
                          className="block truncate text-sm font-medium text-[#111827] hover:text-[#1D4ED8]"
                        >
                          {ex.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-[#6B7280]">
                          {ex.subject_name} · {ex.attempt_count} attempt(s)
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge label={ex.derived_window_state} />
                        <Link
                          href={`/institute/exams/${ex.id}/grading`}
                          className="rounded-lg border border-[#D1D5DB] px-2.5 py-1 text-[11px] font-medium text-[#111827] hover:border-[#1D4ED8]"
                        >
                          Grade ({ex.pending_manual_grading_count})
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
