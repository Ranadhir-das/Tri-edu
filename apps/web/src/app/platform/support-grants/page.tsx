"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface SupportGrantItem {
  id: string;
  institute: string;
  institute_name: string;
  support_user_email: string;
  approved_by_email: string;
  reason: string;
  ticket_reference: string;
  access_level: string;
  expires_at: string;
  revoked_at: string | null;
}

export default function PlatformSupportGrantsPage() {
  const [grants, setGrants] = useState<SupportGrantItem[]>([]);
  const [institutes, setInstitutes] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [instituteId, setInstituteId] = useState("");
  const [ticket, setTicket] = useState("");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("60");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, iRes] = await Promise.all([
        apiRequest<{ data: SupportGrantItem[] }>("/api/v1/platform/support-grants"),
        apiRequest<PaginatedResponse<{ id: string; name: string }>>("/api/v1/platform/institutes?page_size=50"),
      ]);
      setGrants(gRes.data);
      setInstitutes(iRes.data);
      if (iRes.data[0] && !instituteId) setInstituteId(iRes.data[0].id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load support grants.");
    } finally {
      setLoading(false);
    }
  }, [instituteId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [gRes, iRes] = await Promise.all([
          apiRequest<{ data: SupportGrantItem[] }>("/api/v1/platform/support-grants"),
          apiRequest<PaginatedResponse<{ id: string; name: string }>>("/api/v1/platform/institutes?page_size=50"),
        ]);
        if (!active) return;
        setGrants(gRes.data);
        setInstitutes(iRes.data);
        setInstituteId((prev) => (prev || !iRes.data[0] ? prev : iRes.data[0].id));
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load support grants.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/api/v1/platform/support-grants", {
        method: "POST",
        body: {
          institute_id: instituteId,
          ticket_reference: ticket,
          reason,
          duration_minutes: Number(duration),
        },
      });
      setTicket("");
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create grant.");
    }
  };

  const handleRevoke = async (id: string) => {
    await apiRequest(`/api/v1/platform/support-grants/${id}/revoke`, { method: "POST" });
    await load();
  };

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform", href: "/platform" }, { label: "Support Grants" }]}
        title="Audited Support Access Grants"
        description="Platform operators have zero routine access to tenant data. Issue strictly time-limited (<= 4 hours), read-only, ticket-referenced grants."
      />
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : grants.length === 0 ? (
            <EmptyState
              title="No support grants issued"
              description="All support grants are recorded in both Platform and Tenant immutable audit trails."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-3">Institute / Ticket</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {grants.map((g) => {
                    const expired = new Date(g.expires_at) <= new Date();
                    const statusLabel = g.revoked_at ? "REVOKED" : expired ? "EXPIRED" : "ACTIVE";
                    return (
                      <tr key={g.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#14171A]">{g.institute_name}</p>
                          <p className="font-mono text-xs text-[#717680]">{g.ticket_reference}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#525866]">{g.reason}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {new Date(g.expires_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge label={statusLabel} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          {statusLabel === "ACTIVE" ? (
                            <button
                              type="button"
                              onClick={() => handleRevoke(g.id)}
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-medium text-[#991B1B]"
                            >
                              Revoke
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form onSubmit={handleCreate} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3 h-fit">
          <h2 className="text-sm font-semibold text-[#14171A]">Issue Read-Only Support Grant</h2>
          <select
            value={instituteId}
            onChange={(e) => setInstituteId(e.target.value)}
            aria-label="Target institute"
            className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
          >
            {institutes.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Ticket Reference (e.g. SUP-2026-041)"
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
          />
          <textarea
            required
            minLength={10}
            rows={3}
            placeholder="Operational justification (min 10 chars)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
          />
          <div>
            <label htmlFor="grant-dur" className="block text-xs font-medium text-[#525866]">
              Duration (minutes, max 240)
            </label>
            <input
              id="grant-dur"
              type="number"
              min={5}
              max={240}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
          >
            Approve Read-Only Grant
          </button>
        </form>
      </div>
    </AppShell>
  );
}
