"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface AuditRow {
  id: string;
  action: string;
  actor_email: string;
  target_type: string;
  target_id: string;
  reason: string;
  created_at: string;
}

export default function PlatformAuditPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), page_size: "20" });
      if (actionFilter.trim()) qs.set("action", actionFilter.trim());
      const res = await apiRequest<PaginatedResponse<AuditRow>>(
        `/api/v1/platform/audit-events?${qs.toString()}`,
      );
      setRows(res.data);
      setTotalPages(res.pagination.total_pages);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load audit events.");
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const qs = new URLSearchParams({ page: String(page), page_size: "20" });
        if (actionFilter.trim()) qs.set("action", actionFilter.trim());
        const res = await apiRequest<PaginatedResponse<AuditRow>>(
          `/api/v1/platform/audit-events?${qs.toString()}`,
        );
        if (active) {
          setRows(res.data);
          setTotalPages(res.pagination.total_pages);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load audit events.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, actionFilter]);

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform", href: "/platform" }, { label: "Audit Log" }]}
        title="Platform Operational Audit Log"
        description="Append-only PostgreSQL trigger-protected audit trail of authentication, provisioning, and lifecycle actions."
      />
      <div className="mb-4">
        <input
          type="search"
          value={actionFilter}
          onChange={(e) => {
            setPage(1);
            setActionFilter(e.target.value);
          }}
          placeholder="Filter by action (e.g. platform.institute, auth.login)..."
          aria-label="Filter audit action"
          className="w-full max-w-md rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
        />
      </div>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-xs">
              <thead className="bg-[#FFFFFF] uppercase text-[#525866]">
                <tr>
                  <th className="px-4 py-2.5">Timestamp (UTC)</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Target</th>
                  <th className="px-4 py-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E5E0]">
                {rows.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#525866]">
                      {new Date(ev.created_at).toISOString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge label={ev.action} variant="neutral" />
                    </td>
                    <td className="px-4 py-2.5 text-[#14171A]">{ev.actor_email || "system"}</td>
                    <td className="px-4 py-2.5 font-mono text-[#717680]">
                      {ev.target_type} {ev.target_id ? ev.target_id.slice(0, 8) : ""}
                    </td>
                    <td className="px-4 py-2.5 text-[#525866]">{ev.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-[#E6E5E0] bg-[#FBFAF8] px-4 py-2 text-xs">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
