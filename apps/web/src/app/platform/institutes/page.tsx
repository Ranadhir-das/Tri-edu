"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface InstituteRow {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  status: string;
  branch_count: number;
  active_member_count: number;
  subscription: {
    plan_name: string;
    max_branches: number;
    max_students: number;
    max_staff: number;
  } | null;
  created_at: string;
}

export default function PlatformInstitutesPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [rows, setRows] = useState<InstituteRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "15" });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      const res = await apiRequest<PaginatedResponse<InstituteRow>>(
        `/api/v1/platform/institutes?${params.toString()}`,
      );
      setRows(res.data);
      setTotalPages(res.pagination.total_pages);
      setTotalCount(res.pagination.total_count);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, status: err.status });
      } else {
        setError({ message: "Failed to load institutes." });
      }
    } finally {
      setFetching(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    if (!loading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.user.is_platform_superadmin) return;
    let active = true;
    void (async () => {
      try {
        const params = new URLSearchParams({ page: String(page), page_size: "15" });
        if (search.trim()) params.set("search", search.trim());
        if (statusFilter) params.set("status", statusFilter);
        const res = await apiRequest<PaginatedResponse<InstituteRow>>(
          `/api/v1/platform/institutes?${params.toString()}`,
        );
        if (active) {
          setRows(res.data);
          setTotalPages(res.pagination.total_pages);
          setTotalCount(res.pagination.total_count);
          setError(null);
        }
      } catch (err) {
        if (active) {
          if (err instanceof ApiClientError) {
            setError({ message: err.message, status: err.status });
          } else {
            setError({ message: "Failed to load institutes." });
          }
        }
      } finally {
        if (active) setFetching(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loading, me, page, search, statusFilter, router]);

  if (!loading && me && !me.user.is_platform_superadmin) {
    return (
      <AppShell surface="platform">
        <PermissionDeniedView contextLabel={me.user.email} />
      </AppShell>
    );
  }

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform", href: "/platform" }, { label: "Institutes" }]}
        title="Institute Directory"
        description="Provisioned coaching institutes, assigned SaaS plans, and manual operational quotas."
        action={
          <Link
            href="/platform/institutes/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
          >
            <Plus className="h-4 w-4" />
            Onboard Institute
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#717680]" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by institute name or slug..."
            aria-label="Search institutes"
            className="w-full rounded-lg border border-[#D8D7D1] bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm text-[#14171A]"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>

      {error ? <ErrorBanner message={error.message} onRetry={load} /> : null}

      {fetching ? (
        <LoadingSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No institutes match your filter"
          description="Create a new coaching institute to provision branches, built-in roles, and an owner invitation."
          action={
            <Link
              href="/platform/institutes/new"
              className="rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
            >
              Onboard First Institute
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
              <thead className="bg-[#FFFFFF] text-xs font-medium uppercase tracking-wider text-[#525866]">
                <tr>
                  <th className="px-4 py-3">Institute</th>
                  <th className="px-4 py-3">Plan &amp; Quotas</th>
                  <th className="px-4 py-3 text-right">Branches</th>
                  <th className="px-4 py-3 text-right">Active Members</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E5E0]">
                {rows.map((inst) => (
                  <tr key={inst.id} className="hover:bg-[#FBFAF8]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#14171A]">{inst.name}</p>
                      <p className="font-mono text-xs text-[#717680]">
                        {inst.slug} &middot; {inst.timezone} &middot; {inst.currency}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {inst.subscription ? (
                        <div>
                          <p className="font-medium text-[#14171A]">{inst.subscription.plan_name}</p>
                          <p className="text-xs text-[#717680] tabular-nums">
                            Max {inst.subscription.max_students} students / {inst.subscription.max_staff} staff
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-[#717680]">No plan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {inst.branch_count} / {inst.subscription?.max_branches ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{inst.active_member_count}</td>
                    <td className="px-4 py-3">
                      <StatusBadge label={inst.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/platform/institutes/${inst.id}`}
                        className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#14171A] hover:border-[#1B439B] hover:text-[#1B439B]"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-[#E6E5E0] bg-[#FBFAF8] px-4 py-2.5 text-xs text-[#525866]">
            <span className="tabular-nums">
              Total: {totalCount} institute(s) &middot; Page {page} of {totalPages}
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
