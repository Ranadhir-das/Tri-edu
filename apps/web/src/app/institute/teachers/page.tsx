"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface AssignmentRow {
  id: string;
  teacher_membership: string;
  teacher_name: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  subject: string;
  subject_code: string;
  subject_name: string;
  effective_from: string;
  is_primary: boolean;
  status: string;
}

interface TeacherRow {
  membership_id: string;
  full_name: string;
  email: string;
  role_name: string;
  employee_code: string;
  qualification: string;
  specialization: string;
  branches: Array<{ id: string; code: string; name: string }>;
  active_assignment_count: number;
  assignments: AssignmentRow[];
}

interface BatchOption {
  id: string;
  code: string;
  name: string;
  branch_code: string;
}

interface SubjectOption {
  id: string;
  code: string;
  name: string;
}

export default function TeachersDirectoryPage() {
  const { me, hasPermission } = useAuth();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Assignment form
  const [teacherId, setTeacherId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [isPrimary, setIsPrimary] = useState(true);

  // Profile form
  const [profTeacherId, setProfTeacherId] = useState("");
  const [empCode, setEmpCode] = useState("");
  const [qualification, setQualification] = useState("");
  const [specialization, setSpecialization] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [tRes, bRes, sRes] = await Promise.all([
        apiRequest<{ data: TeacherRow[] }>("/api/v1/institutes/current/academics/teachers"),
        apiRequest<PaginatedResponse<BatchOption>>("/api/v1/institutes/current/academics/batches?page_size=50"),
        apiRequest<{ data: SubjectOption[] }>("/api/v1/institutes/current/academics/subjects"),
      ]);
      setTeachers(tRes.data);
      setBatches(bRes.data);
      setSubjects(sRes.data);
      setTeacherId((prev) => prev || tRes.data[0]?.membership_id || "");
      setProfTeacherId((prev) => prev || tRes.data[0]?.membership_id || "");
      setBatchId((prev) => prev || bRes.data[0]?.id || "");
      setSubjectId((prev) => prev || sRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load teacher directory." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [tRes, bRes, sRes] = await Promise.all([
          apiRequest<{ data: TeacherRow[] }>("/api/v1/institutes/current/academics/teachers"),
          apiRequest<PaginatedResponse<BatchOption>>("/api/v1/institutes/current/academics/batches?page_size=50"),
          apiRequest<{ data: SubjectOption[] }>("/api/v1/institutes/current/academics/subjects"),
        ]);
        if (!active) return;
        setTeachers(tRes.data);
        setBatches(bRes.data);
        setSubjects(sRes.data);
        setTeacherId((prev) => prev || tRes.data[0]?.membership_id || "");
        setProfTeacherId((prev) => prev || tRes.data[0]?.membership_id || "");
        setBatchId((prev) => prev || bRes.data[0]?.id || "");
        setSubjectId((prev) => prev || sRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load teacher directory." },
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

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/teacher-assignments", {
        method: "POST",
        body: {
          teacher_membership_id: teacherId,
          batch_id: batchId,
          subject_id: subjectId,
          is_primary: isPrimary,
        },
      });
      setNotice("Teacher assigned to batch & subject.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Assignment failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleEndAssignment = async (assignmentId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/academics/teacher-assignments/${assignmentId}/end`, {
        method: "POST",
      });
      setNotice("Teaching assignment ended and preserved in history.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Could not end assignment." });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/academics/teachers", {
        method: "POST",
        body: {
          membership_id: profTeacherId,
          employee_code: empCode,
          qualification,
          specialization,
        },
      });
      setNotice("Faculty academic profile updated.");
      setEmpCode("");
      setQualification("");
      setSpecialization("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Profile update failed." });
    } finally {
      setBusy(false);
    }
  };

  const canManage = hasPermission("academics.manage");

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Teachers" }]}
        title="Teacher Directory & Academic Workload"
        description="Manage faculty profiles, subject expertise, branch authorizations, and active batch-subject assignments."
        action={
          <Link
            href="/institute/staff"
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            Invite New Teacher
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
        <div className="space-y-4 lg:col-span-2">
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : teachers.length === 0 ? (
            <EmptyState
              title="No active teachers found"
              description="Invite a teacher or teaching assistant from Staff & Directory first, then assign batches here."
            />
          ) : (
            <div className="space-y-4">
              {teachers.map((t) => (
                <section key={t.membership_id} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold text-[#14171A]">{t.full_name}</h2>
                        <StatusBadge label={t.role_name} variant="info" />
                        {t.employee_code ? (
                          <span className="font-mono text-xs text-[#717680]">{t.employee_code}</span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[#717680]">
                        {t.email}
                        {t.qualification ? ` · ${t.qualification}` : ""}
                        {t.specialization ? ` (${t.specialization})` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {t.branches.length > 0 ? (
                        t.branches.map((b) => (
                          <span
                            key={b.id}
                            className="rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] px-2 py-0.5 font-mono text-xs text-[#374151]"
                          >
                            {b.code}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] px-2 py-0.5 text-xs text-[#525866]">
                          All Branches
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#525866]">
                      Active Assignments ({t.active_assignment_count})
                    </p>
                    {t.assignments.length === 0 ? (
                      <p className="text-xs text-[#717680]">No active batch-subject assignments yet.</p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-[#E6E5E0]">
                        <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                          <thead className="bg-[#FBFAF8] text-[#525866]">
                            <tr>
                              <th className="px-3 py-2">Batch</th>
                              <th className="px-3 py-2">Subject</th>
                              <th className="px-3 py-2">Role</th>
                              <th className="px-3 py-2">Effective From</th>
                              {canManage ? <th className="px-3 py-2 text-right">Action</th> : null}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E6E5E0]">
                            {t.assignments.map((a) => (
                              <tr key={a.id}>
                                <td className="px-3 py-2 font-medium text-[#14171A]">
                                  {a.batch_name} <span className="font-mono text-[#717680]">({a.batch_code})</span>
                                </td>
                                <td className="px-3 py-2 text-[#374151]">
                                  {a.subject_name} ({a.subject_code})
                                </td>
                                <td className="px-3 py-2">
                                  <StatusBadge label={a.is_primary ? "PRIMARY" : "SUPPORT"} variant="neutral" />
                                </td>
                                <td className="px-3 py-2 font-mono text-[#525866]">{a.effective_from}</td>
                                {canManage ? (
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleEndAssignment(a.id)}
                                      className="text-xs font-medium text-[#991B1B] hover:underline"
                                    >
                                      End
                                    </button>
                                  </td>
                                ) : null}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {canManage ? (
          <div className="space-y-4">
            <form onSubmit={handleAssign} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Assign Teacher to Batch</h2>
              <p className="text-xs text-[#717680]">
                Server validates branch authorization and prevents teachers from self-assigning.
              </p>
              <div>
                <label htmlFor="ta-teacher" className="block text-xs font-medium text-[#525866]">Teacher *</label>
                <select
                  id="ta-teacher"
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {teachers.map((t) => (
                    <option key={t.membership_id} value={t.membership_id}>
                      {t.full_name} ({t.role_name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ta-batch" className="block text-xs font-medium text-[#525866]">Batch *</label>
                <select
                  id="ta-batch"
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code} · {b.branch_code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ta-subj" className="block text-xs font-medium text-[#525866]">Subject *</label>
                <select
                  id="ta-subj"
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#374151]">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                />
                Primary subject faculty for this batch
              </label>
              <button
                type="submit"
                disabled={busy || !teacherId || !batchId || !subjectId}
                className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
              >
                {busy ? "Assigning..." : "Create Assignment"}
              </button>
            </form>

            <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Update Faculty Profile</h2>
              <div>
                <label htmlFor="pf-teacher" className="block text-xs font-medium text-[#525866]">Faculty Member *</label>
                <select
                  id="pf-teacher"
                  value={profTeacherId}
                  onChange={(e) => setProfTeacherId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {teachers.map((t) => (
                    <option key={t.membership_id} value={t.membership_id}>{t.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pf-code" className="block text-xs font-medium text-[#525866]">Employee Code</label>
                <input
                  id="pf-code"
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="FAC-014"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pf-qual" className="block text-xs font-medium text-[#525866]">Qualification</label>
                <input
                  id="pf-qual"
                  value={qualification}
                  onChange={(e) => setQualification(e.target.value)}
                  placeholder="M.Sc. Physics, IIT Delhi"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="pf-spec" className="block text-xs font-medium text-[#525866]">Specialization</label>
                <input
                  id="pf-spec"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="Electromagnetism & Mechanics"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !profTeacherId}
                className="w-full rounded-lg border border-[#1B439B] bg-white px-4 py-2 text-sm font-medium text-[#1B439B] hover:bg-[#EEF3FF] disabled:opacity-60"
              >
                Save Faculty Profile
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
