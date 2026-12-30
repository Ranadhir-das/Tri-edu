"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface StudentDetailPayload {
  student: {
    id: string;
    admission_number: string;
    full_name: string;
    contact_email: string;
    contact_phone: string;
    date_of_birth: string | null;
    admission_date: string;
    primary_branch_code: string;
    primary_branch_name: string;
    academic_year_label: string;
    status: string;
    notes: string;
  };
  guardians: Array<{
    id: string;
    guardian_name: string;
    guardian_email: string;
    relationship_type: string;
    status: string;
    is_restricted: boolean;
  }>;
  history: Array<{ id: string; event_type: string; actor_email: string; created_at: string }>;
  finance_summary: {
    currency: string;
    total_payable: string;
    total_paid: string;
    outstanding_balance: string;
    ledger_reconciled?: boolean;
  } | null;
}

interface AttendanceSummary {
  summary: { present: number; late: number; absent: number; attendance_percentage: number | null };
}

export default function StudentProfileDetailPage() {
  const params = useParams<{ id: string }>();
  const studentId = params?.id || "";
  const { me } = useAuth();

  const [detail, setDetail] = useState<StudentDetailPayload | null>(null);
  const [attSummary, setAttSummary] = useState<AttendanceSummary["summary"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: StudentDetailPayload }>(
          `/api/v1/institutes/current/admissions/students/${studentId}`,
        );
        if (!active) return;
        setDetail(res.data);
        setError(null);
        apiRequest<{ data: AttendanceSummary }>(
          `/api/v1/institutes/current/attendance/students/${studentId}`,
        )
          .then((a) => {
            if (active) setAttSummary(a.data.summary);
          })
          .catch(() => {});
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load student profile." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [studentId]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute/students" />
      </AppShell>
    );
  }

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[
          { label: "Institute", href: "/institute" },
          { label: "Students", href: "/institute/students" },
          { label: detail?.student.admission_number || "Profile" },
        ]}
        title={detail?.student.full_name || "Student Profile"}
        description={
          detail
            ? `${detail.student.admission_number} · ${detail.student.primary_branch_name} (${detail.student.primary_branch_code})`
            : "Loading student record..."
        }
        action={
          detail ? (
            <div className="flex items-center gap-2">
              <StatusBadge label={detail.student.status} />
              {detail.finance_summary ? (
                <Link
                  href={`/institute/fees/ledger/${detail.student.id}`}
                  className="rounded-lg bg-[#1B4332] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#143326]"
                >
                  Open Fee Ledger
                </Link>
              ) : null}
            </div>
          ) : null
        }
      />

      {error ? <ErrorBanner message={error.message} /> : null}
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : detail ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-xl border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
              <h2 className="text-sm font-semibold text-[#171918]">Student Details</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs text-[#78716C]">Email</dt>
                  <dd className="font-medium text-[#171918]">{detail.student.contact_email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#78716C]">Phone</dt>
                  <dd className="font-medium text-[#171918]">{detail.student.contact_phone || "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#78716C]">Admission Date</dt>
                  <dd className="font-mono text-xs text-[#171918]">{detail.student.admission_date}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#78716C]">Academic Year</dt>
                  <dd className="text-[#171918]">{detail.student.academic_year_label || "—"}</dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#171918]">Linked Guardians</h2>
                <Link href="/institute/guardians" className="text-xs font-medium text-[#1B4332] hover:underline">
                  Manage Verification
                </Link>
              </div>
              {detail.guardians.length === 0 ? (
                <p className="mt-2 text-xs text-[#78716C]">No guardian relationships linked yet.</p>
              ) : (
                <div className="mt-3 divide-y divide-[#E6E2D8]">
                  {detail.guardians.map((g) => (
                    <div key={g.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-medium text-[#171918]">{g.guardian_name}</p>
                        <p className="text-xs text-[#78716C]">
                          {g.guardian_email} · {g.relationship_type.replaceAll("_", " ")}
                        </p>
                      </div>
                      <StatusBadge label={g.status} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
              <h2 className="text-sm font-semibold text-[#171918]">Admission History</h2>
              <ul className="mt-3 space-y-2 text-xs">
                {detail.history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between border-b border-[#EFECE4] pb-2">
                    <span className="font-medium text-[#171918]">{h.event_type.replaceAll("_", " ")}</span>
                    <span className="text-[#78716C]">{h.actor_email} · {new Date(h.created_at).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-xl border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
              <h2 className="text-sm font-semibold text-[#171918]">Attendance Summary</h2>
              {attSummary ? (
                <div className="mt-3 space-y-1.5 text-sm">
                  <p className="text-2xl font-semibold tabular-nums text-[#1B4332]">
                    {attSummary.attendance_percentage !== null ? `${attSummary.attendance_percentage}%` : "No marks yet"}
                  </p>
                  <p className="text-xs text-[#78716C]">
                    Present: {attSummary.present} · Late: {attSummary.late} · Absent: {attSummary.absent}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-xs text-[#78716C]">No finalized attendance recorded yet.</p>
              )}
            </section>

            {detail.finance_summary ? (
              <section className="rounded-xl border border-[#E6E2D8] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-2">
                <h2 className="text-sm font-semibold text-[#171918]">Fee Summary ({detail.finance_summary.currency})</h2>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[#57534E]">Total Payable</dt>
                    <dd className="tabular-nums font-medium">{detail.finance_summary.total_payable}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#57534E]">Recorded Paid</dt>
                    <dd className="tabular-nums text-[#166534]">{detail.finance_summary.total_paid}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[#E6E2D8] pt-1.5">
                    <dt className="font-medium text-[#171918]">Outstanding</dt>
                    <dd className="tabular-nums font-semibold text-[#171918]">
                      {detail.finance_summary.outstanding_balance}
                    </dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section className="rounded-lg border border-[#E6E2D8] bg-[#FAF9F5] p-4 text-xs text-[#78716C]">
                Financial balances are hidden from your current role by server-side authorization policy.
              </section>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
