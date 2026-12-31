"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface AuditRow {
  id: string;
  action: string;
  actor_email: string;
  target_type: string;
  target_id: string;
  created_at: string;
}

export default function InstituteAuditPage() {
  const { me } = useAuth();
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<PaginatedResponse<AuditRow>>("/api/v1/institutes/current/audit-events?page_size=25");
      setRows(res.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load audit log." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<PaginatedResponse<AuditRow>>("/api/v1/institutes/current/audit-events?page_size=25");
        if (active) setRows(res.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load audit log." },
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

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Audit Log" }]}
        title="Institute Audit History"
        description="Immutable tenant-scoped record of membership, role, branch, and support access events."
        action={
          me?.active_membership?.all_branches_access ? (
            <a
              href="/api/v1/institutes/current/exports/audit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D7D1] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          ) : null
        }
      />
      {error ? <ErrorBanner message={error.message} onRetry={load} /> : null}
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
            <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
              <tr>
                <th className="px-4 py-2.5">Timestamp (UTC)</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E5E0]">
              {rows.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums">{new Date(ev.created_at).toISOString()}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge label={ev.action} variant="neutral" />
                  </td>
                  <td className="px-4 py-2.5">{ev.actor_email || "system"}</td>
                  <td className="px-4 py-2.5 font-mono text-[#717680]">
                    {ev.target_type} {ev.target_id ? ev.target_id.slice(0, 8) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
