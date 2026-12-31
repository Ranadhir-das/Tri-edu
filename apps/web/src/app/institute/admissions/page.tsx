"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface EnquiryRow {
  id: string;
  interested_branch_id: string;
  interested_branch_code: string;
  interested_branch_name: string;
  student_name: string;
  student_email: string;
  student_phone: string;
  guardian_name: string;
  guardian_email: string;
  source: string;
  interested_course_name: string;
  status: string;
  next_follow_up_date: string | null;
  notes: string;
  converted_student_id: string | null;
  created_at: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function AdmissionsEnquiriesPage() {
  const { me, hasPermission } = useAuth();
  const [rows, setRows] = useState<EnquiryRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");

  // Create enquiry form
  const [branchId, setBranchId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [studentPhone, setStudentPhone] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [courseName, setCourseName] = useState("");
  const [source, setSource] = useState("WALK_IN");
  const [followUp, setFollowUp] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const qs = new URLSearchParams({ page_size: "50" });
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      const [eRes, bRes] = await Promise.all([
        apiRequest<PaginatedResponse<EnquiryRow>>(`/api/v1/institutes/current/admissions/enquiries?${qs.toString()}`),
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
      ]);
      setRows(eRes.data);
      setBranches(bRes.data);
      setBranchId((prev) => prev || bRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load enquiries." },
      );
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const qs = new URLSearchParams({ page_size: "50" });
        if (search.trim()) qs.set("search", search.trim());
        if (statusFilter) qs.set("status", statusFilter);
        const [eRes, bRes] = await Promise.all([
          apiRequest<PaginatedResponse<EnquiryRow>>(`/api/v1/institutes/current/admissions/enquiries?${qs.toString()}`),
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        ]);
        if (!active) return;
        setRows(eRes.data);
        setBranches(bRes.data);
        setBranchId((prev) => prev || bRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load enquiries." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search, statusFilter]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/admissions/enquiries", {
        method: "POST",
        body: {
          interested_branch_id: branchId,
          student_name: studentName,
          student_email: studentEmail,
          student_phone: studentPhone,
          guardian_name: guardianName,
          guardian_email: guardianEmail,
          interested_course_name: courseName,
          source,
          next_follow_up_date: followUp || null,
          notes,
        },
      });
      setStudentName("");
      setStudentEmail("");
      setStudentPhone("");
      setGuardianName("");
      setGuardianEmail("");
      setCourseName("");
      setFollowUp("");
      setNotes("");
      setNotice("Enquiry logged in admissions CRM pipeline.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Could not create enquiry." });
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (enq: EnquiryRow) => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const email = enq.student_email || `${enq.student_name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@demo.edtech.local`;
      const res = await apiRequest<{ data: { student: { admission_number: string; full_name: string } } }>(
        `/api/v1/institutes/current/admissions/enquiries/${enq.id}/convert`,
        {
          method: "POST",
          body: { email, invite_guardian: Boolean(enq.guardian_email) },
        },
      );
      setNotice(
        `Converted ${res.data.student.full_name} to Student (${res.data.student.admission_number}).`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Conversion failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceStatus = async (enq: EnquiryRow, nextStatus: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/admissions/enquiries/${enq.id}`, {
        method: "PATCH",
        body: { status: nextStatus, follow_up_note: `Stage updated to ${nextStatus}` },
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Status update failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Admissions CRM" }]}
        title="Admissions Enquiry Pipeline"
        description="Track prospective student enquiries, counselling follow-ups, and duplicate-safe conversion to admitted students."
        action={
          <Link
            href="/institute/students"
            className="rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
          >
            View Student Directory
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
          <div className="flex flex-wrap gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, guardian, course, phone..."
              aria-label="Search enquiries"
              className="w-full max-w-xs rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter enquiry status"
              className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            >
              <option value="">All Stages</option>
              <option value="NEW">New</option>
              <option value="CONTACTED">Contacted</option>
              <option value="COUNSELLING_SCHEDULED">Counselling Scheduled</option>
              <option value="INTERESTED">Interested</option>
              <option value="ADMISSION_PENDING">Admission Pending</option>
              <option value="CONVERTED">Converted</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No admissions enquiries found"
              description="Log a walk-in, phone, or referral enquiry on the right to start tracking conversions."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                    <tr>
                      <th className="px-3 py-2.5">Prospect &amp; Course</th>
                      <th className="px-2.5 py-2.5">Branch</th>
                      <th className="px-2.5 py-2.5">Stage</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {rows.map((enq) => (
                      <tr key={enq.id}>
                        <td className="px-3 py-2.5">
                          <p className="text-sm font-medium text-[#14171A]">{enq.student_name}</p>
                          <p className="text-xs text-[#717680]">
                            {enq.interested_course_name || "General"}
                            {enq.next_follow_up_date ? ` · FU: ${enq.next_follow_up_date}` : ""}
                          </p>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap text-xs text-[#525866]">
                          <p className="font-mono font-medium text-[#14171A]">{enq.interested_branch_code}</p>
                          <p className="text-[11px]">{enq.source.replaceAll("_", " ")}</p>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <StatusBadge label={enq.status} />
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">
                          <div className="flex justify-end gap-1.5">
                            {enq.status === "CONVERTED" && enq.converted_student_id ? (
                              <Link
                                href={`/institute/students/${enq.converted_student_id}`}
                                className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B] hover:border-[#1B439B]"
                              >
                                Student
                              </Link>
                            ) : hasPermission("admissions.manage") && enq.status !== "CLOSED" ? (
                              <>
                                {enq.status === "NEW" ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleAdvanceStatus(enq, "INTERESTED")}
                                    className="rounded-lg border border-[#D8D7D1] bg-white px-2 py-1 text-xs font-medium text-[#374151]"
                                  >
                                    Interested
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleConvert(enq)}
                                  className="rounded bg-[#1B439B] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#15357A]"
                                >
                                  Convert
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {hasPermission("admissions.manage") ? (
          <form onSubmit={handleCreate} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">Log New Enquiry</h2>
            <div>
              <label htmlFor="enq-branch" className="block text-xs font-medium text-[#525866]">Branch *</label>
              <select
                id="enq-branch"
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
              <label htmlFor="enq-name" className="block text-xs font-medium text-[#525866]">Student Name *</label>
              <input
                id="enq-name"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Ananya Sharma"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="enq-email" className="block text-xs font-medium text-[#525866]">Student Email</label>
                <input
                  id="enq-email"
                  type="email"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="student@mail.org"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="enq-phone" className="block text-xs font-medium text-[#525866]">Phone</label>
                <input
                  id="enq-phone"
                  value={studentPhone}
                  onChange={(e) => setStudentPhone(e.target.value)}
                  placeholder="+91..."
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="enq-gname" className="block text-xs font-medium text-[#525866]">Guardian Name</label>
                <input
                  id="enq-gname"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="enq-gemail" className="block text-xs font-medium text-[#525866]">Guardian Email</label>
                <input
                  id="enq-gemail"
                  type="email"
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="enq-course" className="block text-xs font-medium text-[#525866]">Interested Course</label>
                <input
                  id="enq-course"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="JEE Main 2026"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="enq-source" className="block text-xs font-medium text-[#525866]">Source</label>
                <select
                  id="enq-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  <option value="WALK_IN">Walk-In</option>
                  <option value="PHONE">Phone</option>
                  <option value="WEBSITE">Website</option>
                  <option value="REFERRAL">Referral</option>
                  <option value="CAMPAIGN">Campaign</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="enq-fu" className="block text-xs font-medium text-[#525866]">Next Follow-Up Date</label>
              <input
                id="enq-fu"
                type="date"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="enq-notes" className="block text-xs font-medium text-[#525866]">Notes</label>
              <textarea
                id="enq-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !branchId}
              className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
            >
              {busy ? "Saving..." : "Create Enquiry"}
            </button>
          </form>
        ) : null}
      </div>
    </AppShell>
  );
}
