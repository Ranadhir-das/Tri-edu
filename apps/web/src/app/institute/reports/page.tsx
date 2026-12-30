"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface EnrollmentReport {
  summary: {
    total_students: number;
    active_students: number;
    withdrawn_students: number;
    completed_students: number;
    total_enquiries: number;
    converted_enquiries: number;
    enquiry_conversion_pct: number;
  };
  branch_breakdown: Array<{
    branch_code: string;
    branch_name: string;
    total: number;
    active: number;
    withdrawn: number;
  }>;
  batch_utilization: Array<{
    batch_id: string;
    batch_code: string;
    batch_name: string;
    branch_code: string;
    course_name: string;
    capacity: number;
    active_enrollments: number;
    utilization_pct: number;
  }>;
  marks_reports_note: string;
}

interface AttendanceReport {
  student_attendance: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    overall_attendance_pct: number | null;
    chronic_threshold_pct: number;
  };
  teacher_summary: {
    active_teacher_assignments: number;
    staff_work_checkins: number;
    staff_present_days: number;
  };
  recent_absences: Array<{
    student_name: string;
    admission_number: string;
    batch_name: string;
    branch_code: string;
    session_date: string;
  }>;
  chronic_absence_students: Array<{
    student_profile_id: string;
    admission_number: string;
    full_name: string;
    attended: number;
    countable_sessions: number;
    attendance_pct: number;
  }>;
}

interface FinanceReport {
  currency: string;
  total_payable: string;
  total_paid: string;
  outstanding_dues: string;
  period_collected: string;
  period_payment_count: number;
  approved_concessions_total: string;
  reversals_total: string;
  reversals_count: number;
  overdue_installments_count: number;
  overdue_amount: string;
}

interface AcademicReport {
  scope: {
    date_from: string | null;
    date_to: string | null;
    published_assessment_count: number;
  };
  examination_participation: {
    total_exams: number;
    total_attempts: number;
    pending_manual_grading: number;
  };
  published_results: {
    total_records: number;
    scored_records: number;
    passed: number;
    failed: number;
    not_attempted: number;
    average_percentage: string | null;
    pass_rate_pct: number | null;
  };
  marks_distribution: Record<string, number>;
  subject_performance: Array<{ subject_name: string; scored_count: number; average_percentage: string }>;
  batch_performance: Array<{ batch_name: string; scored_count: number; average_percentage: string }>;
  homework_completion: {
    published_assignments: number;
    expected_submissions: number;
    submitted_count: number;
    missing_count: number;
    completion_pct: number | null;
    pending_grading: number;
  };
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function ReportsAndExportsPage() {
  const { me, hasPermission } = useAuth();
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchId, setBranchId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [enrollment, setEnrollment] = useState<EnrollmentReport | null>(null);
  const [attendance, setAttendance] = useState<AttendanceReport | null>(null);
  const [academics, setAcademics] = useState<AcademicReport | null>(null);
  const [finance, setFinance] = useState<FinanceReport | null>(null);
  const [financeDenied, setFinanceDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const buildQuery = useCallback(() => {
    const qs = new URLSearchParams();
    if (branchId) qs.set("branch_id", branchId);
    if (dateFrom) qs.set("date_from", dateFrom);
    if (dateTo) qs.set("date_to", dateTo);
    const s = qs.toString();
    return s ? `?${s}` : "";
  }, [branchId, dateFrom, dateTo]);

  const load = useCallback(async () => {
    setError(null);
    const q = buildQuery();
    try {
      const [brRes, enRes, atRes, acRes] = await Promise.all([
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        apiRequest<{ data: EnrollmentReport }>(`/api/v1/institutes/current/reports/enrollment${q}`),
        apiRequest<{ data: AttendanceReport }>(`/api/v1/institutes/current/reports/attendance${q}`),
        apiRequest<{ data: AcademicReport }>(`/api/v1/institutes/current/reports/academics${q}`).catch(() => null),
      ]);
      setBranches(brRes.data);
      setEnrollment(enRes.data);
      setAttendance(atRes.data);
      if (acRes) setAcademics(acRes.data);

      try {
        const fiRes = await apiRequest<{ data: FinanceReport }>(`/api/v1/institutes/current/reports/finance${q}`);
        setFinance(fiRes.data);
        setFinanceDenied(false);
      } catch (fErr) {
        if (fErr instanceof ApiClientError && fErr.status === 403) {
          setFinance(null);
          setFinanceDenied(true);
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load operational reports." },
      );
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (branchId) qs.set("branch_id", branchId);
    if (dateFrom) qs.set("date_from", dateFrom);
    if (dateTo) qs.set("date_to", dateTo);
    const q = qs.toString() ? `?${qs.toString()}` : "";

    void (async () => {
      try {
        const [brRes, enRes, atRes, acRes] = await Promise.all([
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
          apiRequest<{ data: EnrollmentReport }>(`/api/v1/institutes/current/reports/enrollment${q}`),
          apiRequest<{ data: AttendanceReport }>(`/api/v1/institutes/current/reports/attendance${q}`),
          apiRequest<{ data: AcademicReport }>(`/api/v1/institutes/current/reports/academics${q}`).catch(() => null),
        ]);
        if (!active) return;
        setBranches(brRes.data);
        setEnrollment(enRes.data);
        setAttendance(atRes.data);
        if (acRes) setAcademics(acRes.data);
        try {
          const fiRes = await apiRequest<{ data: FinanceReport }>(`/api/v1/institutes/current/reports/finance${q}`);
          if (active) {
            setFinance(fiRes.data);
            setFinanceDenied(false);
          }
        } catch (fErr) {
          if (active && fErr instanceof ApiClientError && fErr.status === 403) {
            setFinance(null);
            setFinanceDenied(true);
          }
        }
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load operational reports." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [branchId, dateFrom, dateTo]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const canExport = hasPermission("reports.export");
  const exportQuery = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Operational Reports" }]}
        title="Operational Reports & Audited CSV Exports"
        description="Real database aggregations strictly bounded by your tenant, branch, and role permissions. CSV exports neutralize spreadsheet formula injection."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}

      {/* Filters & Audited CSV Exports */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
        <div className="flex flex-wrap gap-3">
          <div>
            <label htmlFor="rep-br" className="block text-[11px] font-medium text-[#4B5563]">Branch Scope</label>
            <select
              id="rep-br"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-0.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All Authorized Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rep-from" className="block text-[11px] font-medium text-[#4B5563]">Date From</label>
            <input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-0.5 rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label htmlFor="rep-to" className="block text-[11px] font-medium text-[#4B5563]">Date To</label>
            <input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-0.5 rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        {canExport ? (
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/v1/institutes/current/reports/exports/enrollment${exportQuery}`}
              className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:border-[#1D4ED8]"
            >
              Export Enrollment CSV
            </a>
            <a
              href={`/api/v1/institutes/current/reports/exports/attendance${exportQuery}`}
              className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:border-[#1D4ED8]"
            >
              Export Attendance CSV
            </a>
            <a
              href={`/api/v1/institutes/current/reports/exports/academics${exportQuery}`}
              className="rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:border-[#1D4ED8]"
            >
              Export Academics CSV
            </a>
            {!financeDenied && finance ? (
              <a
                href={`/api/v1/institutes/current/reports/exports/finance${exportQuery}`}
                className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
              >
                Export Finance CSV
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Enrollment & Conversion */}
          {enrollment ? (
            <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111827]">Admissions &amp; Student Enrollment</h2>
                <span className="text-xs text-[#6B7280]">{enrollment.marks_reports_note}</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Active Students</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {enrollment.summary.active_students} / {enrollment.summary.total_students}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Withdrawn</p>
                  <p className="font-mono text-lg font-semibold text-[#991B1B]">
                    {enrollment.summary.withdrawn_students}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Enquiries Logged</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {enrollment.summary.total_enquiries}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Conversion Rate</p>
                  <p className="font-mono text-lg font-semibold text-[#1D4ED8]">
                    {enrollment.summary.enquiry_conversion_pct}%
                  </p>
                </div>
              </div>

              {enrollment.batch_utilization.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
                    <thead className="bg-[#F9FAFB] uppercase text-[#4B5563]">
                      <tr>
                        <th className="px-3 py-2">Batch</th>
                        <th className="px-3 py-2">Branch</th>
                        <th className="px-3 py-2">Course</th>
                        <th className="px-3 py-2 text-right">Enrolled / Cap</th>
                        <th className="px-3 py-2 text-right">Utilization</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {enrollment.batch_utilization.map((b) => (
                        <tr key={b.batch_id}>
                          <td className="px-3 py-2 font-medium text-[#111827]">{b.batch_name} ({b.batch_code})</td>
                          <td className="px-3 py-2 font-mono">{b.branch_code}</td>
                          <td className="px-3 py-2 text-[#4B5563]">{b.course_name}</td>
                          <td className="px-3 py-2 text-right font-mono">{b.active_enrollments}/{b.capacity}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[#1D4ED8]">{b.utilization_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Attendance & Chronic Absences */}
          {attendance ? (
            <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#111827]">Attendance &amp; Chronic Absence Indicators</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Overall Student Attendance</p>
                  <p className="font-mono text-lg font-semibold text-[#1D4ED8]">
                    {attendance.student_attendance.overall_attendance_pct !== null
                      ? `${attendance.student_attendance.overall_attendance_pct}%`
                      : "No finalized records"}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Present / Late / Absent</p>
                  <p className="font-mono text-sm font-semibold text-[#111827]">
                    {attendance.student_attendance.present}P · {attendance.student_attendance.late}L ·{" "}
                    {attendance.student_attendance.absent}A
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Active Teacher Allocations</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {attendance.teacher_summary.active_teacher_assignments}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Staff Work Check-Ins</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {attendance.teacher_summary.staff_work_checkins}
                  </p>
                </div>
              </div>

              {attendance.chronic_absence_students.length > 0 ? (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#991B1B]">
                    Chronic Absence Watchlist (&lt; {attendance.student_attendance.chronic_threshold_pct}%)
                  </p>
                  <div className="overflow-x-auto ed-scrollbar">
                    <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
                      <thead className="bg-[#FEF2F2] text-[#991B1B]">
                        <tr>
                          <th className="px-3 py-2">Admission #</th>
                          <th className="px-3 py-2">Student</th>
                          <th className="px-3 py-2 text-right">Attended</th>
                          <th className="px-3 py-2 text-right">Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {attendance.chronic_absence_students.map((c) => (
                          <tr key={c.student_profile_id}>
                            <td className="px-3 py-2 font-mono">{c.admission_number}</td>
                            <td className="px-3 py-2 font-medium text-[#111827]">{c.full_name}</td>
                            <td className="px-3 py-2 text-right font-mono">{c.attended}/{c.countable_sessions}</td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-[#991B1B]">{c.attendance_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#6B7280]">
                  Zero students currently below the {attendance.student_attendance.chronic_threshold_pct}% attendance threshold.
                </p>
              )}
            </section>
          ) : null}

          {/* Academic Performance & Assessments (Gate G) */}
          {academics ? (
            <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111827]">
                  Academic Performance, Marks Distribution &amp; Homework Completion
                </h2>
                <span className="font-mono text-xs text-[#6B7280]">
                  Based on {academics.scope.published_assessment_count} published exam(s) · {academics.published_results.scored_records} scored result(s)
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Published Mean Score</p>
                  <p className="font-mono text-lg font-semibold text-[#1D4ED8]">
                    {academics.published_results.average_percentage !== null
                      ? `${academics.published_results.average_percentage}%`
                      : "—"}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Pass / Fail / N/A</p>
                  <p className="font-mono text-sm font-semibold text-[#111827]">
                    {academics.published_results.passed}P · {academics.published_results.failed}F ·{" "}
                    {academics.published_results.not_attempted}NA
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Exam Attempts</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {academics.examination_participation.total_attempts}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Pending Manual Grading</p>
                  <p className="font-mono text-lg font-semibold text-[#92400E]">
                    {academics.examination_participation.pending_manual_grading}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Homework Completion</p>
                  <p className="font-mono text-lg font-semibold text-[#111827]">
                    {academics.homework_completion.completion_pct !== null
                      ? `${academics.homework_completion.completion_pct}%`
                      : "—"}
                  </p>
                </div>
              </div>
              {academics.subject_performance.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-[#4B5563]">Subject-Wise Published Performance</p>
                    <div className="overflow-x-auto ed-scrollbar">
                      <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
                        <thead className="bg-[#F9FAFB] text-[#4B5563]">
                          <tr>
                            <th className="px-3 py-1.5">Subject</th>
                            <th className="px-3 py-1.5 text-right">Records</th>
                            <th className="px-3 py-1.5 text-right">Avg %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E7EB]">
                          {academics.subject_performance.map((s) => (
                            <tr key={s.subject_name}>
                              <td className="px-3 py-1.5 font-medium text-[#111827]">{s.subject_name}</td>
                              <td className="px-3 py-1.5 text-right font-mono">{s.scored_count}</td>
                              <td className="px-3 py-1.5 text-right font-mono font-semibold text-[#1D4ED8]">{s.average_percentage}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-[#4B5563]">Marks Distribution Bands</p>
                    <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-5">
                      {[
                        ["90–100%", academics.marks_distribution["90_100"] ?? 0],
                        ["75–89%", academics.marks_distribution["75_89"] ?? 0],
                        ["60–74%", academics.marks_distribution["60_74"] ?? 0],
                        ["35–59%", academics.marks_distribution["35_59"] ?? 0],
                        ["<35%", academics.marks_distribution["below_35"] ?? 0],
                      ].map(([label, cnt]) => (
                        <div key={String(label)} className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-2">
                          <p className="text-[10px] text-[#6B7280]">{label}</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827]">{cnt}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Role-Gated Finance Summary */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111827]">Financial Collections, Dues &amp; Reversals</h2>
            {financeDenied ? (
              <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                Financial report aggregates are restricted to authorized Finance / Administration roles.
              </p>
            ) : finance ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Total Payable</p>
                  <p className="font-mono text-base font-semibold text-[#111827]">
                    {finance.currency} {finance.total_payable}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Period Collected ({finance.period_payment_count})</p>
                  <p className="font-mono text-base font-semibold text-[#166534]">
                    {finance.currency} {finance.period_collected}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Outstanding Dues</p>
                  <p className="font-mono text-base font-semibold text-[#92400E]">
                    {finance.currency} {finance.outstanding_dues}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Overdue ({finance.overdue_installments_count})</p>
                  <p className="font-mono text-base font-semibold text-[#991B1B]">
                    {finance.currency} {finance.overdue_amount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                  <p className="text-xs text-[#6B7280]">Reversals ({finance.reversals_count})</p>
                  <p className="font-mono text-base font-semibold text-[#4B5563]">
                    {finance.currency} {finance.reversals_total}
                  </p>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </AppShell>
  );
}
