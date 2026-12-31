"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface BranchRow {
  id: string;
  code: string;
  name: string;
  city: string;
  timezone: string;
  is_virtual: boolean;
  status: string;
}

export default function InstituteBranchesPage() {
  const { me, hasPermission } = useAuth();
  const [rows, setRows] = useState<BranchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page_size: "50" });
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiRequest<PaginatedResponse<BranchRow>>(
        `/api/v1/institutes/current/branches?${qs.toString()}`,
      );
      setRows(res.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load branches." },
      );
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const qs = new URLSearchParams({ page_size: "50" });
        if (search.trim()) qs.set("search", search.trim());
        const res = await apiRequest<PaginatedResponse<BranchRow>>(
          `/api/v1/institutes/current/branches?${qs.toString()}`,
        );
        if (active) {
          setRows(res.data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load branches." },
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/api/v1/institutes/current/branches", {
        method: "POST",
        body: { code, name, city },
      });
      setCode("");
      setName("");
      setCity("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Failed to create branch." });
    } finally {
      setBusy(false);
    }
  };

  const canCreate = hasPermission("tenancy.branch.manage") && Boolean(me?.active_membership?.all_branches_access);

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Branches" }]}
        title="Branch Management"
        description="Physical and virtual coaching branches scoped strictly to this institute."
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
            placeholder="Search branches by name, code, or city..."
            aria-label="Search branches"
            className="w-full max-w-sm rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
          />
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No branches found"
              description="Create your institute's first physical or virtual branch to start organizing cohorts."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Branch Name</th>
                    <th className="px-4 py-3">City</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {rows.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-mono text-xs">{b.code}</td>
                      <td className="px-4 py-3 font-medium text-[#14171A]">{b.name}</td>
                      <td className="px-4 py-3 text-[#525866]">{b.city || "—"}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={b.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {canCreate ? (
          <form onSubmit={handleCreate} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">Add New Branch</h2>
            <div>
              <label htmlFor="new-br-code" className="block text-xs font-medium text-[#525866]">
                Branch Code *
              </label>
              <input
                id="new-br-code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="SOUTH"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-br-name" className="block text-xs font-medium text-[#525866]">
                Branch Name *
              </label>
              <input
                id="new-br-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="South Campus"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-br-city" className="block text-xs font-medium text-[#525866]">
                City
              </label>
              <input
                id="new-br-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Bengaluru"
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
            >
              {busy ? "Creating..." : "Create Branch"}
            </button>
          </form>
        ) : null}
      </div>
    </AppShell>
  );
}
