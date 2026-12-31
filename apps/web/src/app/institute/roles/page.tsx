"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface RoleItem {
  id: string;
  code: string;
  name: string;
  role_category: string;
  is_system_role: boolean;
  permissions: string[];
}

interface PermItem {
  codename: string;
  module: string;
  description: string;
}

export default function InstituteRolesPage() {
  const { me, hasPermission } = useAuth();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [perms, setPerms] = useState<PermItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rRes, pRes] = await Promise.all([
        apiRequest<{ data: RoleItem[] }>("/api/v1/institutes/current/roles"),
        apiRequest<{ data: PermItem[] }>("/api/v1/institutes/current/permissions"),
      ]);
      setRoles(rRes.data);
      setPerms(pRes.data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? { message: err.message, status: err.status }
          : { message: "Failed to load roles." },
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [rRes, pRes] = await Promise.all([
          apiRequest<{ data: RoleItem[] }>("/api/v1/institutes/current/roles"),
          apiRequest<{ data: PermItem[] }>("/api/v1/institutes/current/permissions"),
        ]);
        if (active) {
          setRoles(rRes.data);
          setPerms(pRes.data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? { message: err.message, status: err.status }
              : { message: "Failed to load roles." },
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

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest("/api/v1/institutes/current/roles", {
        method: "POST",
        body: { code, name, permissions: selectedPerms },
      });
      setCode("");
      setName("");
      setSelectedPerms([]);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? { message: err.message } : { message: "Role creation failed." });
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Roles & Access" }]}
        title="Roles & Permission Matrix"
        description="10 built-in institutional roles plus least-privilege custom roles constrained to your delegation ceiling."
      />
      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error.message} />
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {loading ? (
            <LoadingSkeleton rows={6} />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ed-scrollbar">
              <table className="min-w-full divide-y divide-[#E6E5E0] text-left text-sm">
                <thead className="bg-[#FFFFFF] text-xs uppercase text-[#525866]">
                  <tr>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Permissions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E5E0]">
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#14171A]">{r.name}</p>
                        <p className="font-mono text-xs text-[#717680]">{r.code}</p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={r.is_system_role ? "BUILT_IN" : "CUSTOM"}
                          variant={r.is_system_role ? "info" : "neutral"}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {r.permissions.length} granted
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {hasPermission("tenancy.role.manage") ? (
          <form onSubmit={handleCreateRole} className="h-fit rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#14171A]">Create Custom Least-Privilege Role</h2>
            <p className="text-xs text-[#717680]">
              Only delegatable institute permissions that you currently possess are selectable.
            </p>
            <input
              type="text"
              required
              placeholder="Role code (e.g. DESK_COORDINATOR)"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
            />
            <input
              type="text"
              required
              placeholder="Role name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
            />
            <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border border-[#E6E5E0] p-2.5">
              {perms.map((p) => (
                <label key={p.codename} className="flex items-start gap-2 text-xs text-[#374151]">
                  <input
                    type="checkbox"
                    checked={selectedPerms.includes(p.codename)}
                    onChange={(e) =>
                      setSelectedPerms((prev) =>
                        e.target.checked ? [...prev, p.codename] : prev.filter((x) => x !== p.codename),
                      )
                    }
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-mono font-medium text-[#14171A]">{p.codename}</span>
                    <span className="block text-[11px] text-[#717680]">{p.description}</span>
                  </span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
            >
              Create Custom Role
            </button>
          </form>
        ) : null}
      </div>
    </AppShell>
  );
}
