"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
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
              className="rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
            >
              Upload Study Material
            </Link>
            <Link
              href="/institute/exams"
              className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1324] hover:border-[#0F766E]"
            >
              Manage Examinations
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} />
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Operational Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Published Resources</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#0B1324]">
                {publishedResources}{" "}
                <span className="text-xs font-normal text-[#64748B]">/ {resources.length} total</span>
              </p>
              <Link href="/institute/resources" className="mt-2 inline-block text-xs font-medium text-[#0F766E] hover:underline">
                Open Resource Library →
              </Link>
            </div>

            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Active Homework Assignments</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#0B1324]">{assignments.length}</p>
              <Link href="/institute/assignments" className="mt-2 inline-block text-xs font-medium text-[#0F766E] hover:underline">
                Review Submissions →
              </Link>
            </div>

            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Examinations (Open / Pending Grading)</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#0B1324]">
                {openExams} Open{" "}
                <span className="text-sm font-medium text-[#92400E]">· {pendingManualGrading} pending</span>
              </p>
              <Link href="/institute/exams" className="mt-2 inline-block text-xs font-medium text-[#0F766E] hover:underline">
                Open Assessment Console →
              </Link>
            </div>

            <div className="rounded-lg border border-[#CBD5E1] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">Private Storage &amp; Quarantine</p>
              {storage ? (
                <>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#0B1324]">
                    {formatBytes(storage.used_bytes)}{" "}
                    <span className="text-xs font-normal text-[#64748B]">({storage.file_count} files)</span>
                  </p>
                  <p className="mt-1 text-xs text-[#92400E]">
                    Quarantined awaiting review: <span className="font-mono font-semibold">{storage.quarantined_count}</span>
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-[#64748B]">Scoped to administration roles</p>
              )}
            </div>
          </div>

          {storage && storage.quarantined_count > 0 && hasPermission("lms.file.approve_quarantine") ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
              <span>
                <strong>Fail-Closed Quarantine Active:</strong> {storage.quarantined_count} uploaded file(s) are held in
                quarantine (scanner: <code className="font-mono">{storage.scanner_backend}</code>) and remain
                undownloadable until audited review or external ClamAV clearance.
              </span>
              <Link
                href="/institute/resources#quarantine"
                className="rounded-md bg-[#92400E] px-3 py-1.5 font-medium text-white hover:bg-[#78350F]"
              >
                Review Quarantined Files
              </Link>
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Recent Assignments */}
            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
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
                    <div key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <Link
                          href={`/institute/assignments/${a.id}`}
                          className="text-sm font-medium text-[#0B1324] hover:text-[#0F766E]"
                        >
                          {a.title}
                        </Link>
                        <p className="text-xs text-[#64748B]">
                          {a.subject_name} · {a.batch_name} · Due {new Date(a.due_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-[#475569]">{a.submission_count} sub</span>
                        <StatusBadge label={a.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Examinations */}
            <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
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
                    <div key={ex.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <Link
                          href={`/institute/exams/${ex.id}`}
                          className="text-sm font-medium text-[#0B1324] hover:text-[#0F766E]"
                        >
                          {ex.title}
                        </Link>
                        <p className="text-xs text-[#64748B]">
                          {ex.subject_name} · {ex.attempt_count} attempt(s)
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={ex.derived_window_state} />
                        <Link
                          href={`/institute/exams/${ex.id}/grading`}
                          className="rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-medium text-[#0B1324] hover:border-[#0F766E]"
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
