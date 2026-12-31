"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface PlanItem {
  id: string;
  code: string;
  name: string;
  description: string;
  default_max_branches: number;
  default_max_students: number;
  default_max_staff: number;
  default_storage_gb: number;
  is_active: boolean;
}

export default function PlatformPlansPage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [maxStudents, setMaxStudents] = useState("2000");
  const [maxBranches, setMaxBranches] = useState("5");
  const [maxStaff, setMaxStaff] = useState("100");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: PlanItem[] }>("/api/v1/platform/plans");
      setPlans(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load SaaS plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: PlanItem[] }>("/api/v1/platform/plans");
        if (active) setPlans(res.data);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : "Failed to load SaaS plans.");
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
      await apiRequest("/api/v1/platform/plans", {
        method: "POST",
        body: {
          code,
          name,
          default_max_branches: Number(maxBranches),
          default_max_students: Number(maxStudents),
          default_max_staff: Number(maxStaff),
        },
      });
      setCode("");
      setName("");
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not create plan.");
    }
  };

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform", href: "/platform" }, { label: "SaaS Plans" }]}
        title="Manual SaaS Plans"
        description="Configure subscription tier templates and default branch, student, and staff quotas."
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
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3 text-right">Branches</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Staff</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {plans.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#14171A]">{p.name}</p>
                        <p className="font-mono text-xs text-[#717680]">{p.code}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.default_max_branches}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.default_max_students}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{p.default_max_staff}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={p.is_active ? "ACTIVE" : "INACTIVE"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form onSubmit={handleCreate} className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3 h-fit">
          <h2 className="text-sm font-semibold text-[#14171A]">Create Plan Template</h2>
          <input
            type="text"
            required
            placeholder="Plan code (e.g. academy-plus)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
          />
          <input
            type="text"
            required
            placeholder="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="number"
              min={1}
              value={maxBranches}
              onChange={(e) => setMaxBranches(e.target.value)}
              aria-label="Max branches"
              className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
            />
            <input
              type="number"
              min={10}
              value={maxStudents}
              onChange={(e) => setMaxStudents(e.target.value)}
              aria-label="Max students"
              className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
            />
            <input
              type="number"
              min={1}
              value={maxStaff}
              onChange={(e) => setMaxStaff(e.target.value)}
              aria-label="Max staff"
              className="rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
          >
            Create Plan
          </button>
        </form>
      </div>
    </AppShell>
  );
}
