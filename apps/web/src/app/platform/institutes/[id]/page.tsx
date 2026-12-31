"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface DetailPayload {
  institute: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    status: string;
    suspended_reason: string;
  };
  subscription: {
    id: string;
    plan_name: string;
    max_branches: number;
    max_students: number;
    max_staff: number;
    max_storage_gb: number;
    notes: string;
  } | null;
  branches: Array<{ id: string; code: string; name: string; city: string; status: string }>;
  active_member_count: number;
}

export default function PlatformInstituteDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id || "";

  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [inviteToken, setInviteToken] = useState("");

  const [maxBranches, setMaxBranches] = useState("");
  const [maxStudents, setMaxStudents] = useState("");
  const [maxStaff, setMaxStaff] = useState("");
  const [savedNotice, setSavedNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ data: DetailPayload }>(`/api/v1/platform/institutes/${id}`);
      setDetail(res.data);
      if (res.data.subscription) {
        setMaxBranches(String(res.data.subscription.max_branches));
        setMaxStudents(String(res.data.subscription.max_students));
        setMaxStaff(String(res.data.subscription.max_staff));
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load institute.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: DetailPayload }>(`/api/v1/platform/institutes/${id}`);
        if (!active) return;
        setDetail(res.data);
        setError("");
        if (res.data.subscription) {
          setMaxBranches(String(res.data.subscription.max_branches));
          setMaxStudents(String(res.data.subscription.max_students));
          setMaxStaff(String(res.data.subscription.max_staff));
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load institute.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const handleToggleStatus = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const action = detail.institute.status === "ACTIVE" ? "suspend" : "activate";
      await apiRequest(`/api/v1/platform/institutes/${id}/${action}`, {
        method: "POST",
        body: { reason },
      });
      setConfirmOpen(false);
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateQuotas = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice("");
    setError("");
    try {
      await apiRequest(`/api/v1/platform/institutes/${id}`, {
        method: "PATCH",
        body: {
          max_branches: Number(maxBranches),
          max_students: Number(maxStudents),
          max_staff: Number(maxStaff),
        },
      });
      setSavedNotice("Subscription quotas updated.");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update quotas.");
    }
  };

  const handleInviteOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await apiRequest<{ data: { invite_token: string } }>(
        `/api/v1/platform/institutes/${id}/invite-owner`,
        { method: "POST", body: { email: ownerEmail, full_name: ownerName } },
      );
      setInviteToken(res.data.invite_token);
      setOwnerEmail("");
      setOwnerName("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invitation failed.");
    }
  };

  if (loading) {
    return (
      <AppShell surface="platform">
        <LoadingSkeleton rows={5} />
      </AppShell>
    );
  }

  if (!detail) {
    return (
      <AppShell surface="platform">
        <ErrorBanner message={error || "Institute not found."} onRetry={load} />
      </AppShell>
    );
  }

  const isActive = detail.institute.status === "ACTIVE";

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[
          { label: "Platform", href: "/platform" },
          { label: "Institutes", href: "/platform/institutes" },
          { label: detail.institute.name },
        ]}
        title={detail.institute.name}
        description={`Slug: ${detail.institute.slug} · ${detail.institute.timezone} · ${detail.institute.currency} · ${detail.active_member_count} active member(s)`}
        action={
          <div className="flex items-center gap-2">
            <StatusBadge label={detail.institute.status} />
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium text-white ${
                isActive ? "bg-[#991B1B] hover:bg-[#7F1D1D]" : "bg-[#1B439B] hover:bg-[#15357A]"
              }`}
            >
              {isActive ? "Suspend Institute" : "Activate Institute"}
            </button>
          </div>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      ) : null}
      {savedNotice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {savedNotice}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
          <h2 className="text-sm font-semibold text-[#14171A]">Manual Subscription &amp; Quotas</h2>
          <p className="mt-1 text-xs text-[#717680]">
            Plan: {detail.subscription?.plan_name || "Unassigned"}
          </p>
          <form onSubmit={handleUpdateQuotas} className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="q-br" className="block text-xs font-medium text-[#525866]">
                Max Branches
              </label>
              <input
                id="q-br"
                type="number"
                min={1}
                value={maxBranches}
                onChange={(e) => setMaxBranches(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="q-st" className="block text-xs font-medium text-[#525866]">
                Max Students
              </label>
              <input
                id="q-st"
                type="number"
                min={10}
                value={maxStudents}
                onChange={(e) => setMaxStudents(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="q-sf" className="block text-xs font-medium text-[#525866]">
                Max Staff
              </label>
              <input
                id="q-sf"
                type="number"
                min={1}
                value={maxStaff}
                onChange={(e) => setMaxStaff(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
              >
                Save Quota Limits
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
          <h2 className="text-sm font-semibold text-[#14171A]">Invite Institute Owner</h2>
          <form onSubmit={handleInviteOwner} className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Owner full name"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
              <input
                type="email"
                required
                placeholder="owner@institute.org"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className="rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#14171A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1F2937]"
            >
              Generate Owner Invitation
            </button>
          </form>
          {inviteToken ? (
            <div className="mt-3 rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] p-3 text-xs">
              <p className="font-medium text-[#14171A]">One-time invite path:</p>
              <code className="mt-1 block break-all font-mono text-[#1B439B]">/invite/{inviteToken}</code>
            </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-[#14171A]">
            Branch Summary ({detail.branches.length})
          </h2>
          <div className="overflow-x-auto ed-scrollbar">
            <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
              <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                <tr>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Branch Name</th>
                  <th className="px-3 py-2">City</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E5E0]">
                {detail.branches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3 py-2 font-mono text-xs">{b.code}</td>
                    <td className="px-3 py-2 font-medium text-[#14171A]">{b.name}</td>
                    <td className="px-3 py-2 text-[#525866]">{b.city || "—"}</td>
                    <td className="px-3 py-2">
                      <StatusBadge label={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={isActive ? "Suspend Institute?" : "Reactivate Institute?"}
        description={
          isActive
            ? "Suspending this institute immediately revokes all active staff, teacher, student, and guardian sessions."
            : "Reactivating restores workspace access for active memberships."
        }
        confirmLabel={isActive ? "Confirm Suspension" : "Confirm Activation"}
        danger={isActive}
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleToggleStatus}
      >
        <label htmlFor="status-reason" className="block text-xs font-medium text-[#525866]">
          Audit Reason
        </label>
        <input
          id="status-reason"
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Document operational reason..."
          className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
        />
      </ConfirmDialog>
    </AppShell>
  );
}
