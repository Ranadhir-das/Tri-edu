"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface MemberRow {
  id: string;
  full_name: string;
  email: string;
  role_name: string;
  role_category: string;
  all_branches_access: boolean;
  branches: Array<{ id: string; code: string; name: string }>;
  status: string;
}

interface RoleOption {
  id: string;
  code: string;
  name: string;
  role_category: string;
}

interface BranchOption {
  id: string;
  code: string;
  name: string;
}

export default function InstituteStaffPage() {
  const { me, hasPermission } = useAuth();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [search, setSearch] = useState("");

  const [invEmail, setInvEmail] = useState("");
  const [invName, setInvName] = useState("");
  const [invRoleId, setInvRoleId] = useState("");
  const [allBranches, setAllBranches] = useState(false);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [generatedToken, setGeneratedToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<MemberRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page_size: "50" });
      if (search.trim()) qs.set("search", search.trim());
      const [mRes, rRes, bRes] = await Promise.all([
        apiRequest<PaginatedResponse<MemberRow>>(`/api/v1/institutes/current/memberships?${qs.toString()}`),
        apiRequest<{ data: RoleOption[] }>("/api/v1/institutes/current/roles"),
        apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
      ]);
      setMembers(mRes.data);
      setRoles(rRes.data);
      setBranches(bRes.data);
      if (!invRoleId) {
        const teacher = rRes.data.find((r) => r.code === "TEACHER") || rRes.data[0];
        if (teacher) setInvRoleId(teacher.id);
      }
      if (selectedBranchIds.length === 0 && bRes.data[0]) {
        setSelectedBranchIds([bRes.data[0].id]);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load staff directory." },
      );
    } finally {
      setLoading(false);
    }
  }, [search, invRoleId, selectedBranchIds.length]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const qs = new URLSearchParams({ page_size: "50" });
        if (search.trim()) qs.set("search", search.trim());
        const [mRes, rRes, bRes] = await Promise.all([
          apiRequest<PaginatedResponse<MemberRow>>(`/api/v1/institutes/current/memberships?${qs.toString()}`),
          apiRequest<{ data: RoleOption[] }>("/api/v1/institutes/current/roles"),
          apiRequest<PaginatedResponse<BranchOption>>("/api/v1/institutes/current/branches?page_size=50"),
        ]);
        if (!active) return;
        setMembers(mRes.data);
        setRoles(rRes.data);
        setBranches(bRes.data);
        setError(null);
        setInvRoleId((prev) => {
          if (prev) return prev;
          const teacher = rRes.data.find((r) => r.code === "TEACHER") || rRes.data[0];
          return teacher ? teacher.id : prev;
        });
        setSelectedBranchIds((prev) => (prev.length === 0 && bRes.data[0] ? [bRes.data[0].id] : prev));
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load staff directory." },
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [search]);

  if (error?.status === 403) {
    return (
      <AppShell surface="institute">
        <PermissionDeniedView contextLabel={me?.active_membership?.role_name} returnHref="/institute" />
      </AppShell>
    );
  }

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setGeneratedToken("");
    try {
      const res = await apiRequest<{ data: { invite_token: string } }>(
        "/api/v1/institutes/current/invitations",
        {
          method: "POST",
          body: {
            email: invEmail,
            full_name: invName,
            role_id: invRoleId,
            all_branches_access: allBranches,
            branch_ids: allBranches ? [] : selectedBranchIds,
          },
        },
      );
      setGeneratedToken(res.data.invite_token);
      setInvEmail("");
      setInvName("");
      await load();
    } catch (err) {
      if (err instanceof ApiClientError) {
        const details = err.fieldErrors
          ? Object.entries(err.fieldErrors)
              .map(([k, v]) => `${k}: ${v.join(", ")}`)
              .join(" | ")
          : "";
        setError({ message: details ? `${err.message} (${details})` : err.message, status: err.status });
      } else {
        setError({ message: "Invitation failed." });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMembership = async () => {
    if (!toggleTarget) return;
    setBusy(true);
    try {
      const nextStatus = toggleTarget.status === "ACTIVE" ? "DEACTIVATED" : "ACTIVE";
      await apiRequest(`/api/v1/institutes/current/memberships/${toggleTarget.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      setToggleTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Update failed." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Staff & Directory" }]}
        title="Staff Directory & Invitations"
        description="Manage memberships, assign authorized roles and branch scopes, or deactivate access immediately."
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} onRetry={load} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search members by name, email, or role..."
            aria-label="Search members"
            className="w-full max-w-sm rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
          />

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                  <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Branch Scope</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[#14171A]">{m.full_name}</p>
                          <p className="text-xs text-[#717680]">{m.email}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#374151]">{m.role_name}</td>
                        <td className="px-4 py-3 text-xs text-[#525866]">
                          {m.all_branches_access
                            ? "All branches"
                            : m.branches.map((b) => b.code).join(", ") || "None"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge label={m.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          {hasPermission("tenancy.membership.manage") ? (
                            <button
                              type="button"
                              onClick={() => setToggleTarget(m)}
                              className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#374151] hover:bg-[#FFFFFF]"
                            >
                              {m.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
                            </button>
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

        {hasPermission("tenancy.membership.manage") ? (
          <form onSubmit={handleInvite} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">Invite Staff / Teacher</h2>
            <div>
              <label htmlFor="inv-name" className="block text-xs font-medium text-[#525866]">
                Full Name *
              </label>
              <input
                id="inv-name"
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Meera Iyer"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-email" className="block text-xs font-medium text-[#525866]">
                Email *
              </label>
              <input
                id="inv-email"
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="teacher@academy.org"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="inv-role" className="block text-xs font-medium text-[#525866]">
                Assigned Role *
              </label>
              <select
                id="inv-role"
                value={invRoleId}
                onChange={(e) => setInvRoleId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            {me?.active_membership?.all_branches_access ? (
              <label className="flex items-center gap-2 text-xs text-[#374151]">
                <input
                  type="checkbox"
                  checked={allBranches}
                  onChange={(e) => setAllBranches(e.target.checked)}
                />
                Grant access across all branches
              </label>
            ) : null}
            {!allBranches ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#525866]">Branch Scope</p>
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-xs text-[#374151]">
                    <input
                      type="checkbox"
                      checked={selectedBranchIds.includes(b.id)}
                      onChange={(e) => {
                        setSelectedBranchIds((prev) =>
                          e.target.checked ? [...prev, b.id] : prev.filter((x) => x !== b.id),
                        );
                      }}
                    />
                    {b.name} ({b.code})
                  </label>
                ))}
              </div>
            ) : null}
            <button
              type="submit"
              disabled={busy || loading || !invRoleId}
              className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
            >
              {busy ? "Sending..." : "Send Invitation"}
            </button>
            {generatedToken ? (
              <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs">
                <p className="font-medium text-[#166534]">Invitation created! Share onboarding path:</p>
                <code
                  data-testid="staff-invite-link"
                  className="mt-1 block break-all rounded bg-white p-1.5 font-mono text-[#14171A] border border-[#BBF7D0]"
                >
                  /invite/{generatedToken}
                </code>
              </div>
            ) : null}
          </form>
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === "ACTIVE" ? "Deactivate Membership?" : "Reactivate Membership?"}
        description={
          toggleTarget?.status === "ACTIVE"
            ? `Deactivating ${toggleTarget.full_name} immediately revokes active browser and mobile sessions for this institute.`
            : `Reactivating restores access for ${toggleTarget?.full_name}.`
        }
        confirmLabel={toggleTarget?.status === "ACTIVE" ? "Deactivate Membership" : "Reactivate"}
        danger={toggleTarget?.status === "ACTIVE"}
        busy={busy}
        onCancel={() => setToggleTarget(null)}
        onConfirm={handleToggleMembership}
      />
    </AppShell>
  );
}
