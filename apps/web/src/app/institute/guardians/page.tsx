"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface GuardianRow {
  id: string;
  guardian_name: string;
  guardian_email: string;
  student_name: string;
  admission_number: string;
  relationship_type: string;
  status: string;
  effective_from: string | null;
  effective_to: string | null;
  verified_by_email: string | null;
  revocation_reason: string;
}

interface StudentOption {
  id: string;
  full_name: string;
  admission_number: string;
}

export default function GuardiansVerificationPage() {
  const { me, hasPermission } = useAuth();
  const [rows, setRows] = useState<GuardianRow[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [studentId, setStudentId] = useState("");
  const [gName, setGName] = useState("");
  const [gEmail, setGEmail] = useState("");
  const [relType, setRelType] = useState("MOTHER");
  const [revokeTarget, setRevokeTarget] = useState<GuardianRow | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [gRes, sRes] = await Promise.all([
        apiRequest<PaginatedResponse<GuardianRow>>("/api/v1/institutes/current/admissions/guardians?page_size=50"),
        apiRequest<PaginatedResponse<StudentOption>>("/api/v1/institutes/current/admissions/students?page_size=50"),
      ]);
      setRows(gRes.data);
      setStudents(sRes.data);
      setStudentId((prev) => prev || sRes.data[0]?.id || "");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load guardian relationships." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [gRes, sRes] = await Promise.all([
          apiRequest<PaginatedResponse<GuardianRow>>("/api/v1/institutes/current/admissions/guardians?page_size=50"),
          apiRequest<PaginatedResponse<StudentOption>>("/api/v1/institutes/current/admissions/students?page_size=50"),
        ]);
        if (!active) return;
        setRows(gRes.data);
        setStudents(sRes.data);
        setStudentId((prev) => prev || sRes.data[0]?.id || "");
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load guardian relationships." },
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

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/admissions/guardians", {
        method: "POST",
        body: {
          student_profile_id: studentId,
          guardian_full_name: gName,
          guardian_email: gEmail,
          relationship_type: relType,
          verify_immediately: false,
        },
      });
      setGName("");
      setGEmail("");
      setNotice("Guardian linked in PENDING_VERIFICATION state. Verify after identity confirmation.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Could not link guardian." });
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/admissions/guardians/${id}/verify`, {
        method: "POST",
        body: { note: "Verified by institute admissions staff" },
      });
      setNotice("Guardian relationship verified. Scoped online access is now active.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Verification failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/institutes/current/admissions/guardians/${revokeTarget.id}/revoke`, {
        method: "POST",
        body: { reason: "Revoked by institute admissions staff" },
      });
      setRevokeTarget(null);
      setNotice("Guardian access revoked immediately for online API requests.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Revocation failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Guardians" }]}
        title="Guardian Verification & Access Control"
        description="Unverified, expired, and revoked guardian relationships grant zero academic or financial access."
      />

      {error ? <div className="mb-4"><ErrorBanner message={error.message} onRetry={load} /></div> : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : rows.length === 0 ? (
            <EmptyState title="No guardian links yet" description="Link a guardian to an enrolled student to begin verification." />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
                  <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                    <tr>
                      <th className="px-3 py-2.5">Guardian</th>
                      <th className="px-2.5 py-2.5">Student &amp; Relation</th>
                      <th className="px-2.5 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2.5">
                          <p className="text-sm font-medium text-[#14171A]">{r.guardian_name}</p>
                          <p className="text-[11px] text-[#717680]">{r.guardian_email}</p>
                        </td>
                        <td className="px-2.5 py-2.5">
                          <p className="font-medium text-[#14171A]">{r.student_name}</p>
                          <p className="font-mono text-[11px] text-[#717680]">
                            {r.admission_number} · {r.relationship_type.replaceAll("_", " ")}
                          </p>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap"><StatusBadge label={r.status} /></td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">
                          {hasPermission("admissions.manage") ? (
                            <div className="flex justify-end gap-1.5">
                              {r.status === "PENDING_VERIFICATION" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleVerify(r.id)}
                                  className="rounded bg-[#1B439B] px-2.5 py-1 text-xs font-medium text-white"
                                >
                                  Verify
                                </button>
                              ) : null}
                              {r.status === "VERIFIED" || r.status === "PENDING_VERIFICATION" ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setRevokeTarget(r)}
                                  className="rounded-lg border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-medium text-[#991B1B]"
                                >
                                  Revoke
                                </button>
                              ) : null}
                            </div>
                          ) : null}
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
          <form onSubmit={handleLink} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">Link &amp; Invite Guardian</h2>
            <div>
              <label htmlFor="g-stu" className="block text-xs font-medium text-[#525866]">Student *</label>
              <select
                id="g-stu"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} ({s.admission_number})</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="g-name" className="block text-xs font-medium text-[#525866]">Guardian Name *</label>
              <input
                id="g-name"
                required
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="g-email" className="block text-xs font-medium text-[#525866]">Guardian Email *</label>
              <input
                id="g-email"
                type="email"
                required
                value={gEmail}
                onChange={(e) => setGEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="g-rel" className="block text-xs font-medium text-[#525866]">Relationship *</label>
              <select
                id="g-rel"
                value={relType}
                onChange={(e) => setRelType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
              >
                <option value="MOTHER">Mother</option>
                <option value="FATHER">Father</option>
                <option value="LEGAL_GUARDIAN">Legal Guardian</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy || !studentId}
              className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
            >
              Create Pending Link
            </button>
          </form>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Guardian Relationship?"
        description={`Revoking ${revokeTarget?.guardian_name} immediately terminates online academic and financial visibility for ${revokeTarget?.student_name}.`}
        confirmLabel="Confirm Revocation"
        danger={true}
        busy={busy}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={handleRevoke}
      />
    </AppShell>
  );
}
