"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileCheck2, FolderLock, HardDrive, NotebookPen, ShieldAlert } from "lucide-react";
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
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Learning & Assessments Overview" }]}
        title="Learning Operations & Assessment Oversight"
        description="Real PostgreSQL metrics for private study materials, fail-closed file quarantine, homework completion, conventional examinations, and controlled result publication."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/institute/resources"
              className="rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#115E59]"
            >
              Upload Study Material
            </Link>
            <Link
              href="/institute/exams"
              className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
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
          {/* Operational Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Published Resources</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]">
                  <FolderLock className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-[#0B1324]">
                  {publishedResources}{" "}
                  <span className="text-xs font-normal text-[#64748B]">/ {resources.length} total</span>
                </p>
                <Link
                  href="/institute/resources"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Open Resource Library
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Active Homework</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]">
                  <NotebookPen className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-[#0B1324]">{assignments.length}</p>
                <Link
                  href="/institute/assignments"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Review Submissions
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Examinations</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]">
                  <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-[#0B1324]">
                  {openExams} Open
                  <span className="ml-2 text-xs font-semibold text-[#92400E]">· {pendingManualGrading} pending</span>
                </p>
                <Link
                  href="/institute/exams"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                >
                  Open Assessment Console
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Private Storage</p>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3">
                {storage ? (
                  <>
                    <p className="font-mono text-xl font-semibold text-[#0B1324]">
                      {formatBytes(storage.used_bytes)}{" "}
                      <span className="text-xs font-normal text-[#64748B]">({storage.file_count} files)</span>
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className="h-1.5 rounded-full bg-[#0F766E]"
                        style={{ width: `${Math.min(100, storage.used_pct)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-[#92400E]">
                      Quarantined awaiting review:{" "}
                      <span className="font-mono font-semibold">{storage.quarantined_count}</span>
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#64748B]">Scoped to administration roles</p>
                )}
              </div>
            </div>
          </div>

          {storage && storage.quarantined_count > 0 && hasPermission("lms.file.approve_quarantine") ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3.5 text-xs text-[#92400E]">
              <div className="flex min-w-0 items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="leading-relaxed">
                  <strong>Fail-Closed Quarantine Active:</strong> {storage.quarantined_count} uploaded file(s) are held in
                  quarantine (scanner: <code className="font-mono">{storage.scanner_backend}</code>) and remain
                  undownloadable until audited review or external ClamAV clearance.
                </span>
              </div>
              <Link
                href="/institute/resources#quarantine"
                className="shrink-0 rounded-lg bg-[#92400E] px-3.5 py-1.5 font-medium text-white transition-colors hover:bg-[#78350F]"
              >
                Review Quarantined Files
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Recent Assignments */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0B1324]">Recent Homework Assignments</h2>
                <Link href="/institute/assignments" className="text-xs font-medium text-[#0F766E] hover:underline">
                  View all
                </Link>
              </div>
              {assignments.length === 0 ? (
                <p className="text-xs text-[#64748B]">No homework assignments created yet.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {assignments.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/institute/assignments/${a.id}`}
                          className="block truncate text-sm font-medium text-[#0B1324] hover:text-[#0F766E]"
                        >
                          {a.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-[#64748B]">
                          {a.subject_name} · {a.batch_name} · Due {new Date(a.due_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-xs text-[#475569]">{a.submission_count} sub</span>
                        <StatusBadge label={a.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Examinations */}
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#0B1324]">Examinations &amp; Grading Pipeline</h2>
                <Link href="/institute/results" className="text-xs font-medium text-[#0F766E] hover:underline">
                  Result Publication →
                </Link>
              </div>
              {exams.length === 0 ? (
                <p className="text-xs text-[#64748B]">No examinations configured yet.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {exams.slice(0, 5).map((ex) => (
                    <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/institute/exams/${ex.id}`}
                          className="block truncate text-sm font-medium text-[#0B1324] hover:text-[#0F766E]"
                        >
                          {ex.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-[#64748B]">
                          {ex.subject_name} · {ex.attempt_count} attempt(s)
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge label={ex.derived_window_state} />
                        <Link
                          href={`/institute/exams/${ex.id}/grading`}
                          className="rounded-lg border border-[#CBD5E1] px-2.5 py-1 text-[11px] font-medium text-[#0B1324] transition-colors hover:border-[#0F766E]"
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
