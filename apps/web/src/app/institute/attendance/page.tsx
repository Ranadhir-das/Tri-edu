"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface SessionOption {
  id: string;
  batch_name: string;
  batch_code: string;
  subject_name: string;
  teacher_name: string;
  scheduled_start_at: string;
  status: string;
}

interface RegisterRecord {
  id: string;
  enrollment: string;
  student_name: string;
  admission_number: string;
  status: string;
  qr_checked_in: boolean;
  qr_checked_in_at: string | null;
  note: string;
}

interface RegisterPayload {
  register: {
    id: string;
    session: string;
    status: string;
    version: number;
    finalized_by_email: string | null;
    finalized_at: string | null;
  };
  records: RegisterRecord[];
  summary: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    unmarked: number;
    attendance_percentage: number | null;
  };
}

interface CorrectionRow {
  id: string;
  record: string;
  student_name: string;
  requested_by_email: string;
  original_status: string;
  proposed_status: string;
  reason: string;
  review_status: string;
  reviewed_by_email: string | null;
}

const STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;

function ClassroomAttendanceInner() {
  const searchParams = useSearchParams();
  const { me, hasPermission } = useAuth();
  const isTeacher =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT";
  const surface = isTeacher ? "teacher" : "institute";

  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState(searchParams.get("session") || "");
  const [registerData, setRegisterData] = useState<RegisterPayload | null>(null);
  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [corrections, setCorrections] = useState<CorrectionRow[]>([]);
  const [qrTokenInfo, setQrTokenInfo] = useState<{ token: string; expires_at: string; note: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Correction modal state
  const [corrRecordId, setCorrRecordId] = useState("");
  const [corrStatus, setCorrStatus] = useState("PRESENT");
  const [corrReason, setCorrReason] = useState("");

  const loadRegister = useCallback(async (sessionId: string) => {
    if (!sessionId) return;
    try {
      const res = await apiRequest<{ data: RegisterPayload }>(
        `/api/v1/institutes/current/attendance/sessions/${sessionId}/register`,
      );
      setRegisterData(res.data);
      const map: Record<string, string> = {};
      for (const r of res.data.records) {
        map[r.enrollment] = r.status;
      }
      setDraftMarks(map);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Could not open session attendance register." },
      );
    }
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [sRes, cRes] = await Promise.all([
        apiRequest<PaginatedResponse<SessionOption>>("/api/v1/institutes/current/academics/sessions?page_size=30"),
        apiRequest<{ data: CorrectionRow[] }>("/api/v1/institutes/current/attendance/corrections").catch(() => ({
          data: [] as CorrectionRow[],
        })),
      ]);
      setSessions(sRes.data);
      setCorrections(cRes.data);
      const sid = selectedSessionId || sRes.data[0]?.id || "";
      setSelectedSessionId(sid);
      if (sid) {
        await loadRegister(sid);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load attendance workspace." },
      );
    } finally {
      setLoading(false);
    }
  }, [selectedSessionId, loadRegister]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [sRes, cRes] = await Promise.all([
          apiRequest<PaginatedResponse<SessionOption>>("/api/v1/institutes/current/academics/sessions?page_size=30"),
          apiRequest<{ data: CorrectionRow[] }>("/api/v1/institutes/current/attendance/corrections").catch(() => ({
            data: [] as CorrectionRow[],
          })),
        ]);
        if (!active) return;
        setSessions(sRes.data);
        setCorrections(cRes.data);
        const paramSid = searchParams.get("session");
        const sid = paramSid || sRes.data[0]?.id || "";
        setSelectedSessionId(sid);
        if (sid) {
          const rRes = await apiRequest<{ data: RegisterPayload }>(
            `/api/v1/institutes/current/attendance/sessions/${sid}/register`,
          );
          if (!active) return;
          setRegisterData(rRes.data);
          const map: Record<string, string> = {};
          for (const r of rRes.data.records) map[r.enrollment] = r.status;
          setDraftMarks(map);
        }
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load attendance workspace." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [searchParams]);

  if (error?.status === 403) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref={isTeacher ? "/teacher" : "/institute"} />
      </AppShell>
    );
  }

  const handleBulkMark = (st: string) => {
    if (!registerData) return;
    const next: Record<string, string> = { ...draftMarks };
    for (const r of registerData.records) {
      next[r.enrollment] = st;
    }
    setDraftMarks(next);
  };

  const handleSaveDraft = async () => {
    if (!registerData || !selectedSessionId) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const entries = registerData.records.map((r) => ({
        enrollment_id: r.enrollment,
        status: draftMarks[r.enrollment] || r.status,
      }));
      const res = await apiRequest<{ data: RegisterPayload }>(
        `/api/v1/institutes/current/attendance/sessions/${selectedSessionId}/register`,
        {
          method: "PUT",
          body: {
            entries,
            expected_version: registerData.register.version,
            client_op_id: `web-${Date.now()}`,
          },
        },
      );
      setRegisterData(res.data);
      setNotice(`Draft saved (Register v${res.data.register.version}).`);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to save draft." });
    } finally {
      setBusy(false);
    }
  };

  const handleFinalize = async () => {
    if (!registerData || !selectedSessionId) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await handleSaveDraft();
      const res = await apiRequest<{ data: RegisterPayload }>(
        `/api/v1/institutes/current/attendance/sessions/${selectedSessionId}/register/finalize`,
        { method: "POST" },
      );
      setRegisterData(res.data);
      setNotice("Attendance register finalized. Subsequent edits require an audited correction request.");
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Finalization failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleRotateQr = async () => {
    if (!selectedSessionId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: { token: string; expires_at: string; note: string } }>(
        `/api/v1/institutes/current/attendance/sessions/${selectedSessionId}/qr-token`,
        { method: "POST", body: { ttl_seconds: 90 } },
      );
      setQrTokenInfo(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Could not issue QR token." });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrRecordId) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/api/v1/institutes/current/attendance/corrections", {
        method: "POST",
        body: { record_id: corrRecordId, proposed_status: corrStatus, reason: corrReason },
      });
      setCorrRecordId("");
      setCorrReason("");
      setNotice("Audited attendance correction submitted for review.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Correction request failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewCorrection = async (correctionId: string, approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/attendance/corrections/${correctionId}/review`, {
        method: "POST",
        body: { approve, review_note: approve ? "Verified & approved." : "Rejected." },
      });
      setNotice(`Correction ${approve ? "approved" : "rejected"} with immutable audit event.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Review failed." });
    } finally {
      setBusy(false);
    }
  };

  const isFinalized = registerData?.register.status === "FINALIZED";

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: isTeacher ? "Teacher" : "Institute", href: isTeacher ? "/teacher" : "/institute" },
          { label: "Classroom Attendance" },
        ]}
        title="Classroom Student Attendance Register"
        description="Roster opens UNMARKED by design. Rotating QR check-ins record evidence only — teacher review and finalization remain mandatory."
        action={
          <Link
            href="/institute/attendance/staff"
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            Teacher Work Attendance
          </Link>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={loadAll} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No class sessions available"
          description="Schedule a class session in Timetable & Classes before opening a student attendance register."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="att-sess" className="text-xs font-semibold uppercase text-[#525866]">
                Class Session
              </label>
              <select
                id="att-sess"
                value={selectedSessionId}
                onChange={(e) => {
                  setSelectedSessionId(e.target.value);
                  setQrTokenInfo(null);
                  void loadRegister(e.target.value);
                }}
                className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.batch_code} · {s.subject_name} ({new Date(s.scheduled_start_at).toLocaleDateString()}) [{s.status}]
                  </option>
                ))}
              </select>
              {registerData ? <StatusBadge label={registerData.register.status} /> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {!isFinalized ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRotateQr}
                    className="rounded-lg border border-[#1B439B] bg-white px-3 py-1.5 text-xs font-medium text-[#1B439B] hover:bg-[#EEF3FF]"
                  >
                    Rotate 90s QR Token
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleBulkMark("PRESENT")}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#374151]"
                  >
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveDraft}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#14171A]"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleFinalize}
                    className="rounded-lg bg-[#1B439B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                  >
                    Finalize Register
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {qrTokenInfo ? (
            <div className="rounded-lg border border-[#C7D7FE] bg-[#EEF3FF] p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1E3A8A]">
                  Active Rotating Session Check-In Token (Zero PII Embedded)
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#14171A] break-all">
                  {qrTokenInfo.token}
                </p>
                <p className="mt-0.5 text-xs text-[#15357A]">
                  {qrTokenInfo.note} Expires: {new Date(qrTokenInfo.expires_at).toLocaleTimeString()}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRotateQr}
                className="rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-medium text-white"
              >
                Rotate Now
              </button>
            </div>
          ) : null}

          {registerData ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3">
                  <p className="text-[11px] uppercase text-[#717680]">Present</p>
                  <p className="font-mono text-xl font-semibold text-[#166534]">{registerData.summary.present}</p>
                </div>
                <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3">
                  <p className="text-[11px] uppercase text-[#717680]">Late</p>
                  <p className="font-mono text-xl font-semibold text-[#92400E]">{registerData.summary.late}</p>
                </div>
                <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3">
                  <p className="text-[11px] uppercase text-[#717680]">Absent</p>
                  <p className="font-mono text-xl font-semibold text-[#991B1B]">{registerData.summary.absent}</p>
                </div>
                <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3">
                  <p className="text-[11px] uppercase text-[#717680]">Unmarked</p>
                  <p className="font-mono text-xl font-semibold text-[#525866]">{registerData.summary.unmarked}</p>
                </div>
                <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3">
                  <p className="text-[11px] uppercase text-[#717680]">Attendance %</p>
                  <p className="font-mono text-xl font-semibold text-[#14171A]">
                    {registerData.summary.attendance_percentage !== null &&
                    registerData.summary.attendance_percentage !== undefined
                      ? `${registerData.summary.attendance_percentage}%`
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                  <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                    <tr>
                      <th className="px-4 py-3">Admission #</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">QR Evidence</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Marking / Correction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {registerData.records.map((rec) => {
                      const current = draftMarks[rec.enrollment] || rec.status;
                      return (
                        <tr key={rec.id}>
                          <td className="px-4 py-3 font-mono text-xs text-[#525866]">{rec.admission_number}</td>
                          <td className="px-4 py-3 font-medium text-[#14171A]">{rec.student_name}</td>
                          <td className="px-4 py-3 text-xs">
                            {rec.qr_checked_in ? (
                              <StatusBadge label="QR EVIDENCE" variant="info" />
                            ) : (
                              <span className="text-[#9CA3AF]">None</span>
                            )}
                          </td>
                          <td className="px-4 py-3"><StatusBadge label={current} /></td>
                          <td className="px-4 py-3 text-right">
                            {!isFinalized ? (
                              <div className="inline-flex rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] p-0.5">
                                {STATUSES.map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() =>
                                      setDraftMarks((prev) => ({ ...prev, [rec.enrollment]: st }))
                                    }
                                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                      current === st
                                        ? "bg-[#1B439B] text-white"
                                        : "text-[#525866] hover:text-[#14171A]"
                                    }`}
                                  >
                                    {st.slice(0, 1) + st.slice(1).toLowerCase()}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setCorrRecordId(rec.id)}
                                className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B]"
                              >
                                Request Correction
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {corrRecordId ? (
            <form onSubmit={handleRequestCorrection} className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#92400E]">Submit Audited Attendance Correction</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value)}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <input
                  required
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="Reason for correction..."
                  className="sm:col-span-2 rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="rounded-xl bg-[#1B439B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15357A]">
                  Submit Request
                </button>
                <button
                  type="button"
                  onClick={() => setCorrRecordId("")}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs text-[#374151]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          {corrections.length > 0 ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Audited Attendance Corrections Queue</h2>
              <div className="overflow-x-auto ed-scrollbar">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FBFAF8] text-[#525866]">
                    <tr>
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2">Change</th>
                      <th className="px-3 py-2">Reason</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {corrections.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 font-medium text-[#14171A]">{c.student_name}</td>
                        <td className="px-3 py-2 font-mono">{c.original_status} → {c.proposed_status}</td>
                        <td className="px-3 py-2 text-[#525866]">{c.reason}</td>
                        <td className="px-3 py-2"><StatusBadge label={c.review_status} /></td>
                        <td className="px-3 py-2 text-right">
                          {c.review_status === "PENDING" && hasPermission("attendance.correction.approve") ? (
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewCorrection(c.id, true)}
                                className="rounded bg-[#1B439B] px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewCorrection(c.id, false)}
                                className="rounded-lg border border-[#FECACA] bg-white px-2 py-1 text-[11px] font-medium text-[#991B1B]"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#717680]">{c.reviewed_by_email || "Pending"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}

export default function ClassroomAttendancePage() {
  return (
    <Suspense
      fallback={
        <AppShell surface="institute">
          <LoadingSkeleton rows={6} />
        </AppShell>
      }
    >
      <ClassroomAttendanceInner />
    </Suspense>
  );
}
