"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface StudentRow {
  id: string;
  admission_number: string;
  full_name: string;
  contact_email: string;
  contact_phone: string;
  primary_branch_code: string;
  primary_branch_name: string;
  admission_date: string;
  academic_year_label: string;
  status: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

interface DryRunResult {
  job: { id: string; status: string; total_rows: number; valid_rows: number; invalid_rows: number; committed_rows: number };
  rows: Array<{ id: string; row_number: number; status: string; error_messages: string[]; raw_data: Record<string, string> }>;
}

export default function StudentsDirectoryPage() {
  const { me, hasPermission } = useAuth();
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"register" | "import">("register");

  // Direct registration
  const [regBranch, setRegBranch] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regGuardianEmail, setRegGuardianEmail] = useState("");
  const [regGuardianName, setRegGuardianName] = useState("");
  const [busy, setBusy] = useState(false);

  // CSV Bulk Import
  const [csvText, setCsvText] = useState("full_name,email,branch_code,phone\n");
  const [dryRun, setDryRun] = useState<DryRunResult | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const qs = new URLSearchParams({ page_size: "50" });
      if (search.trim()) qs.set("search", search.trim());
      if (branchFilter) qs.set("branch_id", branchFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const [sRes, bRes] = await Promise.all([
        apiRequest<PaginatedResponse<StudentRow>>(`/api/v1/institutes/current/admissions/students?${qs.toString()}`),
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
      ]);
      setRows(sRes.data);
      setBranches(bRes.data);
      setRegBranch((prev) => prev || bRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load students." },
      );
    } finally {
      setLoading(false);
    }
  }, [search, branchFilter, statusFilter]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const qs = new URLSearchParams({ page_size: "50" });
        if (search.trim()) qs.set("search", search.trim());
        if (branchFilter) qs.set("branch_id", branchFilter);
        if (statusFilter) qs.set("status", statusFilter);
        const [sRes, bRes] = await Promise.all([
          apiRequest<PaginatedResponse<StudentRow>>(`/api/v1/institutes/current/admissions/students?${qs.toString()}`),
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        ]);
        if (!active) return;
        setRows(sRes.data);
        setBranches(bRes.data);
        setRegBranch((prev) => prev || bRes.data[0]?.id || "");
        setError(null);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load students." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search, branchFilter, statusFilter]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const res = await apiRequest<{ data: { student: { admission_number: string; full_name: string } } }>(
        "/api/v1/institutes/current/admissions/students",
        {
          method: "POST",
          body: {
            primary_branch_id: regBranch,
            full_name: regName,
            email: regEmail,
            phone: regPhone,
            guardian_email: regGuardianEmail,
            guardian_name: regGuardianName,
          },
        },
      );
      setNotice(`Registered ${res.data.student.full_name} (${res.data.student.admission_number}).`);
      setRegName("");
      setRegEmail("");
      setRegPhone("");
      setRegGuardianEmail("");
      setRegGuardianName("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Registration failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleDryRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: DryRunResult }>("/api/v1/institutes/current/admissions/imports", {
        method: "POST",
        body: {
          filename: "web-import.csv",
          csv_content: csvText,
          idempotency_key: `web-imp-${Date.now()}`,
        },
      });
      setDryRun(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Dry run failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async () => {
    if (!dryRun) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: DryRunResult }>(
        `/api/v1/institutes/current/admissions/imports/${dryRun.job.id}/commit`,
        { method: "POST" },
      );
      setDryRun(res.data);
      setNotice(`Committed ${res.data.job.committed_rows} valid student record(s).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Commit failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Students" }]}
        title="Student Directory"
        description="Institute-scoped student profiles with minimized PII, branch isolation, and dry-run bulk CSV import."
        action={
          hasPermission("admissions.manage") ? (
            <a
              href="/api/v1/institutes/current/admissions/imports/template"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
            >
              <Download className="h-3.5 w-3.5" />
              CSV Import Template
            </a>
          ) : null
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
              placeholder="Search name, admission #, email..."
              aria-label="Search students"
              className="w-full max-w-xs rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            />
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Filter by branch"
              className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter student status"
              className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="COMPLETED">Completed</option>
              <option value="WITHDRAWN">Withdrawn</option>
            </select>
          </div>

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : rows.length === 0 ? (
            <EmptyState title="No students registered" description="Register a student directly or convert an enquiry." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                  <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                    <tr>
                      <th className="px-4 py-3">Admission #</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Branch</th>
                      <th className="px-4 py-3">Admitted</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {rows.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#14171A]">
                          {s.admission_number}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#14171A]">{s.full_name}</p>
                          <p className="text-xs text-[#717680]">{s.contact_email}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#374151]">{s.primary_branch_code}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#525866]">{s.admission_date}</td>
                        <td className="px-4 py-3"><StatusBadge label={s.status} /></td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/institute/students/${s.id}`}
                            className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#1B439B] hover:border-[#1B439B]"
                          >
                            Open Profile
                          </Link>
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
          <div className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <div className="flex gap-2 border-b border-[#E6E5E0] pb-2">
              <button
                type="button"
                onClick={() => setTab("register")}
                className={`rounded px-3 py-1 text-xs font-medium ${tab === "register" ? "bg-[#14171A] text-white" : "text-[#525866]"}`}
              >
                Direct Admission
              </button>
              <button
                type="button"
                onClick={() => setTab("import")}
                className={`inline-flex items-center gap-1 rounded px-3 py-1 text-xs font-medium ${tab === "import" ? "bg-[#14171A] text-white" : "text-[#525866]"}`}
              >
                <Upload className="h-3 w-3" />
                Bulk CSV Import
              </button>
            </div>

            {tab === "register" ? (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label htmlFor="stu-branch" className="block text-xs font-medium text-[#525866]">Primary Branch *</label>
                  <select
                    id="stu-branch"
                    value={regBranch}
                    onChange={(e) => setRegBranch(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="stu-name" className="block text-xs font-medium text-[#525866]">Full Name *</label>
                  <input
                    id="stu-name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="stu-email" className="block text-xs font-medium text-[#525866]">Email *</label>
                  <input
                    id="stu-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="stu-phone" className="block text-xs font-medium text-[#525866]">Phone</label>
                  <input
                    id="stu-phone"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                  />
                </div>
                <div className="border-t border-[#E6E5E0] pt-2">
                  <p className="text-xs font-medium text-[#525866]">Optional Guardian (Pending Verification)</p>
                  <input
                    placeholder="Guardian Name"
                    value={regGuardianName}
                    onChange={(e) => setRegGuardianName(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Guardian Email"
                    value={regGuardianEmail}
                    onChange={(e) => setRegGuardianEmail(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !regBranch}
                  className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
                >
                  {busy ? "Admitting..." : "Register Student"}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <form onSubmit={handleDryRun} className="space-y-2">
                  <label htmlFor="csv-box" className="block text-xs font-medium text-[#525866]">
                    Paste CSV (Required: full_name, email, branch_code)
                  </label>
                  <textarea
                    id="csv-box"
                    rows={5}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full rounded-lg border border-[#D8D7D1] p-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg border border-[#1B439B] bg-white px-3 py-1.5 text-xs font-medium text-[#1B439B]"
                  >
                    Run Dry-Run Validation
                  </button>
                </form>
                {dryRun ? (
                  <div className="rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] p-3 text-xs space-y-2">
                    <p className="font-medium text-[#14171A]">
                      Preview: {dryRun.job.valid_rows} valid / {dryRun.job.invalid_rows} invalid ({dryRun.job.status})
                    </p>
                    {dryRun.job.invalid_rows > 0 ? (
                      <a
                        href={`/api/v1/institutes/current/admissions/imports/${dryRun.job.id}/error-report`}
                        className="inline-block text-[#991B1B] underline"
                      >
                        Download Error Report CSV
                      </a>
                    ) : null}
                    {dryRun.job.status === "DRY_RUN_READY" && dryRun.job.valid_rows > 0 ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCommitImport}
                        className="w-full rounded bg-[#1B439B] px-3 py-1.5 font-medium text-white"
                      >
                        Confirm &amp; Commit {dryRun.job.valid_rows} Valid Row(s)
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
