"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface StaffWorkRow {
  id: string;
  staff_name: string;
  staff_email: string;
  branch_code: string;
  branch_name: string;
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  status: string;
  notes: string;
}

interface StaffCorrectionRow {
  id: string;
  work_attendance: string;
  requested_by_email: string;
  original_status: string;
  proposed_status: string;
  reason: string;
  review_status: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function StaffWorkAttendancePage() {
  const { me, hasPermission } = useAuth();
  const isTeacher =
    me?.active_membership?.role_category === "TEACHER" ||
    me?.active_membership?.role_category === "TEACHING_ASSISTANT";
  const surface = isTeacher ? "teacher" : "institute";

  const [records, setRecords] = useState<StaffWorkRow[]>([]);
  const [corrections, setCorrections] = useState<StaffCorrectionRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchId, setBranchId] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [wRes, cRes, bRes] = await Promise.all([
        apiRequest<PaginatedResponse<StaffWorkRow>>("/api/v1/institutes/current/attendance/staff?page_size=50"),
        apiRequest<{ data: StaffCorrectionRow[] }>("/api/v1/institutes/current/attendance/staff/corrections").catch(
          () => ({ data: [] as StaffCorrectionRow[] }),
        ),
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
      ]);
      setRecords(wRes.data);
      setCorrections(cRes.data);
      setBranches(bRes.data);
      setBranchId((p) => p || bRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load staff work attendance." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [wRes, cRes, bRes] = await Promise.all([
          apiRequest<PaginatedResponse<StaffWorkRow>>("/api/v1/institutes/current/attendance/staff?page_size=50"),
          apiRequest<{ data: StaffCorrectionRow[] }>("/api/v1/institutes/current/attendance/staff/corrections").catch(
            () => ({ data: [] as StaffCorrectionRow[] }),
          ),
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        ]);
        if (!active) return;
        setRecords(wRes.data);
        setCorrections(cRes.data);
        setBranches(bRes.data);
        setBranchId((p) => p || bRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load staff work attendance." },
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
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref={isTeacher ? "/teacher" : "/institute"} />
      </AppShell>
    );
  }

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/attendance/staff/check-in", {
        method: "POST",
        body: { branch_id: branchId, notes },
      });
      setNotes("");
      setNotice("Daily staff check-in recorded.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Check-in failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/attendance/staff/${id}/check-out`, {
        method: "POST",
        body: { notes: "Completed scheduled shift." },
      });
      setNotice("Staff check-out timestamp recorded.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Check-out failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (id: string, approve: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/attendance/staff/corrections/${id}/review`, {
        method: "POST",
        body: { approve },
      });
      setNotice(`Staff attendance correction ${approve ? "approved" : "rejected"}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Review failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: isTeacher ? "Teacher" : "Institute", href: isTeacher ? "/teacher" : "/institute" },
          { label: "Teacher & Staff Work Attendance" },
        ]}
        title="Teacher & Staff Work Attendance"
        description="Dedicated shift check-in/check-out log kept strictly separate from classroom student attendance (zero biometric or GPS tracking)."
        action={
          <Link
            href="/institute/attendance"
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            Student Attendance Register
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
          ) : records.length === 0 ? (
            <EmptyState
              title="No work attendance records yet"
              description="Use the Check-In form on the right to record today's shift."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-3">Date &amp; Staff</th>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Check-In / Out</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {records.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#14171A]">{r.staff_name}</p>
                        <p className="font-mono text-xs text-[#717680]">{r.work_date}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#374151]">{r.branch_code}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[#525866]">
                        In: {new Date(r.check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {" · "}
                        Out:{" "}
                        {r.check_out_at
                          ? new Date(r.check_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                          : "Active"}
                      </td>
                      <td className="px-4 py-3"><StatusBadge label={r.status} /></td>
                      <td className="px-4 py-3 text-right">
                        {!r.check_out_at && r.staff_email === me?.user.email ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleCheckOut(r.id)}
                            className="rounded-lg border border-[#1B439B] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B]"
                          >
                            Check Out
                          </button>
                        ) : (
                          <span className="text-xs text-[#717680]">{r.notes || "—"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {corrections.length > 0 ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#14171A]">Staff Attendance Correction Requests</h2>
              <div className="overflow-x-auto ed-scrollbar">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FBFAF8] text-[#525866]">
                    <tr>
                      <th className="px-3 py-2">Requested By</th>
                      <th className="px-3 py-2">Status Change</th>
                      <th className="px-3 py-2">Reason</th>
                      <th className="px-3 py-2">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {corrections.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 text-[#14171A]">{c.requested_by_email}</td>
                        <td className="px-3 py-2 font-mono">{c.original_status} → {c.proposed_status}</td>
                        <td className="px-3 py-2 text-[#525866]">{c.reason}</td>
                        <td className="px-3 py-2">
                          {c.review_status === "PENDING" && hasPermission("attendance.correction.approve") ? (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReview(c.id, true)}
                                className="rounded bg-[#1B439B] px-2 py-0.5 text-[11px] text-white"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReview(c.id, false)}
                                className="rounded-lg border border-[#FECACA] px-2 py-0.5 text-[11px] text-[#991B1B]"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <StatusBadge label={c.review_status} />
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

        <form onSubmit={handleCheckIn} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#14171A]">Record Today&apos;s Check-In</h2>
          <div>
            <label htmlFor="sw-branch" className="block text-xs font-medium text-[#525866]">Branch *</label>
            <select
              id="sw-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sw-notes" className="block text-xs font-medium text-[#525866]">Shift Notes</label>
            <input
              id="sw-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Morning physics sessions"
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !branchId}
            className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
          >
            {busy ? "Recording..." : "Check In Now"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
