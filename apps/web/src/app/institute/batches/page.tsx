"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface BatchRow {
  id: string;
  branch: string;
  branch_code: string;
  branch_name: string;
  academic_year_name: string;
  course_code: string;
  course_name: string;
  code: string;
  name: string;
  capacity: number;
  active_enrollment_count: number;
  start_date: string;
  end_date: string;
  status: string;
}

interface EnrollmentRow {
  id: string;
  student_profile: string;
  student_name: string;
  admission_number: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  effective_from: string;
  effective_to: string | null;
  status: string;
  transfer_reason: string;
  fee_policy_note: string;
}

interface RosterData {
  batch: BatchRow;
  enrollments: EnrollmentRow[];
  teachers: Array<{ id: string; teacher_name: string; subject_name: string; is_primary: boolean }>;
}

interface OptionItem {
  id: string;
  code?: string;
  name?: string;
  full_name?: string;
  admission_number?: string;
}

export default function BatchesPage() {
  const { me, hasPermission } = useAuth();
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [branches, setBranches] = useState<OptionItem[]>([]);
  const [years, setYears] = useState<OptionItem[]>([]);
  const [courses, setCourses] = useState<OptionItem[]>([]);
  const [students, setStudents] = useState<OptionItem[]>([]);
  const [selectedRoster, setSelectedRoster] = useState<RosterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Create Batch form
  const [branchId, setBranchId] = useState("");
  const [yearId, setYearId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("40");
  const [startDate, setStartDate] = useState("2026-04-15");
  const [endDate, setEndDate] = useState("2027-03-15");

  // Enroll Student form
  const [enrBatchId, setEnrBatchId] = useState("");
  const [enrStudentId, setEnrStudentId] = useState("");

  // Transfer form
  const [transferEnrollmentId, setTransferEnrollmentId] = useState("");
  const [transferTargetBatchId, setTransferTargetBatchId] = useState("");
  const [transferReason, setTransferReason] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [bRes, brRes, yRes, cRes, stRes] = await Promise.all([
        apiRequest<PaginatedResponse<BatchRow>>("/api/v1/institutes/current/academics/batches?page_size=50"),
        apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/branches?page_size=50"),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/academic-years"),
        apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/courses"),
        apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/admissions/students?page_size=50").catch(
          () => ({ data: [] as OptionItem[] }),
        ),
      ]);
      setBatches(bRes.data);
      setBranches(brRes.data);
      setYears(yRes.data);
      setCourses(cRes.data);
      setStudents(stRes.data);
      setBranchId((p) => p || brRes.data[0]?.id || "");
      setYearId((p) => p || yRes.data[0]?.id || "");
      setCourseId((p) => p || cRes.data[0]?.id || "");
      setEnrBatchId((p) => p || bRes.data[0]?.id || "");
      setEnrStudentId((p) => p || stRes.data[0]?.id || "");
      setTransferTargetBatchId((p) => p || bRes.data[1]?.id || bRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load batches." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRoster = useCallback(async (batchId: string) => {
    try {
      const res = await apiRequest<{ data: RosterData }>(
        `/api/v1/institutes/current/academics/batches/${batchId}/roster`,
      );
      setSelectedRoster(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Could not load batch roster." });
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [bRes, brRes, yRes, cRes, stRes] = await Promise.all([
          apiRequest<PaginatedResponse<BatchRow>>("/api/v1/institutes/current/academics/batches?page_size=50"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/branches?page_size=50"),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/academic-years"),
          apiRequest<{ data: OptionItem[] }>("/api/v1/institutes/current/academics/courses"),
          apiRequest<PaginatedResponse<OptionItem>>("/api/v1/institutes/current/admissions/students?page_size=50").catch(
            () => ({ data: [] as OptionItem[] }),
          ),
        ]);
        if (!active) return;
        setBatches(bRes.data);
        setBranches(brRes.data);
        setYears(yRes.data);
        setCourses(cRes.data);
        setStudents(stRes.data);
        setBranchId((p) => p || brRes.data[0]?.id || "");
        setYearId((p) => p || yRes.data[0]?.id || "");
        setCourseId((p) => p || cRes.data[0]?.id || "");
        setEnrBatchId((p) => p || bRes.data[0]?.id || "");
        setEnrStudentId((p) => p || stRes.data[0]?.id || "");
        setTransferTargetBatchId((p) => p || bRes.data[1]?.id || bRes.data[0]?.id || "");
        if (bRes.data[0]?.id) {
          const rRes = await apiRequest<{ data: RosterData }>(
            `/api/v1/institutes/current/academics/batches/${bRes.data[0].id}/roster`,
          ).catch(() => null);
          if (active && rRes) setSelectedRoster(rRes.data);
        }
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load batches." },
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

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const canManage = hasPermission("academics.manage");

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/batches", {
        method: "POST",
        body: {
          branch_id: branchId,
          academic_year_id: yearId,
          course_id: courseId,
          code,
          name,
          capacity: Number(capacity),
          start_date: startDate,
          end_date: endDate,
          status: "ACTIVE",
        },
      });
      setCode("");
      setName("");
      setNotice("Batch created with transaction-safe capacity enforcement.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Batch creation failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/enrollments", {
        method: "POST",
        body: { student_profile_id: enrStudentId, batch_id: enrBatchId },
      });
      setNotice("Student enrolled in batch.");
      await load();
      await loadRoster(enrBatchId);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Enrollment failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferEnrollmentId) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/academics/enrollments/${transferEnrollmentId}/transfer`, {
        method: "POST",
        body: { target_batch_id: transferTargetBatchId, reason: transferReason },
      });
      setTransferEnrollmentId("");
      setTransferReason("");
      setNotice(
        "Historical batch transfer completed. Prior attendance & fee agreements remain preserved without silent modification.",
      );
      await load();
      if (selectedRoster) await loadRoster(selectedRoster.batch.id);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Transfer failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Batches" }]}
        title="Batch Management & Student Enrollments"
        description="Manage batch capacities, inspect active rosters, enroll students safely under row locking, and perform historical transfers."
        action={
          <Link
            href="/institute/timetable"
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            Open Timetable
          </Link>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : batches.length === 0 ? (
            <EmptyState title="No batches configured" description="Create your first academic batch on the right." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                  <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                    <tr>
                      <th className="px-4 py-3">Batch &amp; Course</th>
                      <th className="px-4 py-3">Branch / Year</th>
                      <th className="px-4 py-3">Capacity</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Roster</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {batches.map((b) => {
                      const pct = Math.min(100, Math.round((b.active_enrollment_count / Math.max(1, b.capacity)) * 100));
                      return (
                        <tr
                          key={b.id}
                          className={selectedRoster?.batch.id === b.id ? "bg-[#EEF3FF]" : undefined}
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#14171A]">{b.name}</p>
                            <p className="text-xs text-[#717680]">
                              <span className="font-mono">{b.code}</span> · {b.course_name}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#525866]">
                            <p className="font-mono text-[#14171A]">{b.branch_code}</p>
                            <p>{b.academic_year_name}</p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="w-28">
                              <div className="flex justify-between font-mono text-xs text-[#374151]">
                                <span>{b.active_enrollment_count}/{b.capacity}</span>
                                <span>{pct}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E6E5E0]">
                                <div className="h-full bg-[#1B439B]" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3"><StatusBadge label={b.status} /></td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => loadRoster(b.id)}
                              className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B] hover:border-[#1B439B]"
                            >
                              Inspect Roster
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {selectedRoster ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E5E0] pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#14171A]">
                    Roster — {selectedRoster.batch.name} ({selectedRoster.batch.code})
                  </h2>
                  <p className="text-xs text-[#717680]">
                    Assigned Faculty:{" "}
                    {selectedRoster.teachers.length > 0
                      ? selectedRoster.teachers.map((t) => `${t.teacher_name} (${t.subject_name})`).join(", ")
                      : "None assigned yet"}
                  </p>
                </div>
                <span className="font-mono text-xs text-[#525866]">
                  {selectedRoster.batch.start_date} → {selectedRoster.batch.end_date}
                </span>
              </div>

              {selectedRoster.enrollments.length === 0 ? (
                <p className="text-xs text-[#717680]">No students enrolled in this batch yet.</p>
              ) : (
                <div className="overflow-x-auto ed-scrollbar">
                  <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                    <thead className="bg-[#FBFAF8] text-[#525866]">
                      <tr>
                        <th className="px-3 py-2">Adm #</th>
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2">Effective</th>
                        <th className="px-3 py-2">Status</th>
                        {canManage ? <th className="px-3 py-2 text-right">Transfer</th> : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E5E0]">
                      {selectedRoster.enrollments.map((enr) => (
                        <tr key={enr.id}>
                          <td className="px-3 py-2 font-mono text-[#14171A]">{enr.admission_number}</td>
                          <td className="px-3 py-2 font-medium text-[#14171A]">{enr.student_name}</td>
                          <td className="px-3 py-2 font-mono text-[#525866]">
                            {enr.effective_from}
                            {enr.effective_to ? ` → ${enr.effective_to}` : ""}
                          </td>
                          <td className="px-3 py-2"><StatusBadge label={enr.status} /></td>
                          {canManage ? (
                            <td className="px-3 py-2 text-right">
                              {enr.status === "ACTIVE" ? (
                                <button
                                  type="button"
                                  onClick={() => setTransferEnrollmentId(enr.id)}
                                  className="text-xs font-medium text-[#1B439B] hover:underline"
                                >
                                  Transfer Batch
                                </button>
                              ) : (
                                <span className="text-[#9CA3AF]">Historical</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {transferEnrollmentId ? (
                <form
                  onSubmit={handleTransfer}
                  className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-2.5"
                >
                  <p className="text-xs font-semibold text-[#92400E]">
                    Historical Batch Transfer — Fee Policy Notice
                  </p>
                  <p className="text-xs text-[#92400E]">
                    Existing attendance logs and student fee agreements stay attached to their historical records and are
                    never silently altered or transferred. Create a separate fee adjustment if required.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      value={transferTargetBatchId}
                      onChange={(e) => setTransferTargetBatchId(e.target.value)}
                      className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-xs"
                    >
                      {batches
                        .filter((b) => b.id !== selectedRoster.batch.id)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            Target: {b.name} ({b.code})
                          </option>
                        ))}
                    </select>
                    <input
                      required
                      value={transferReason}
                      onChange={(e) => setTransferReason(e.target.value)}
                      placeholder="Transfer reason (e.g., Shift to evening slot)"
                      className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Confirm Transfer
                    </button>
                    <button
                      type="button"
                      onClick={() => setTransferEnrollmentId("")}
                      className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs text-[#374151]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}
        </div>

        {canManage ? (
          <div className="space-y-4">
            <form onSubmit={handleEnroll} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Enroll Student in Batch</h2>
              <div>
                <label htmlFor="enr-stu" className="block text-xs font-medium text-[#525866]">Student *</label>
                <select
                  id="enr-stu"
                  value={enrStudentId}
                  onChange={(e) => setEnrStudentId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.admission_number})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="enr-batch" className="block text-xs font-medium text-[#525866]">Batch *</label>
                <select
                  id="enr-batch"
                  value={enrBatchId}
                  onChange={(e) => setEnrBatchId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.active_enrollment_count}/{b.capacity})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={busy || !enrStudentId || !enrBatchId}
                className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
              >
                Enroll Student
              </button>
            </form>

            <form onSubmit={handleCreateBatch} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Create Batch</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  aria-label="Branch"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.code}</option>
                  ))}
                </select>
                <select
                  value={yearId}
                  onChange={(e) => setYearId(e.target.value)}
                  aria-label="Academic year"
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-2 text-xs"
                >
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>{y.code}</option>
                  ))}
                </select>
              </div>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                aria-label="Course"
                className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                ))}
              </select>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="JEE-B2"
                  aria-label="Batch code"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                />
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="JEE Evening Beta"
                  aria-label="Batch name"
                  className="col-span-2 rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="number"
                  min={1}
                  required
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  aria-label="Batch capacity"
                  className="rounded-lg border border-[#D8D7D1] px-2.5 py-2 text-xs"
                />
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  aria-label="Batch start date"
                  className="rounded-lg border border-[#D8D7D1] px-2 py-2 text-xs"
                />
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  aria-label="Batch end date"
                  className="rounded-lg border border-[#D8D7D1] px-2 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !branchId || !yearId || !courseId}
                className="w-full rounded-lg border border-[#1B439B] bg-white px-4 py-2 text-sm font-medium text-[#1B439B] hover:bg-[#EEF3FF] disabled:opacity-60"
              >
                Create Batch
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
