"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Shield } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiClientError } from "@/lib/api";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

export default function SelectMembershipPage() {
  const router = useRouter();
  const { me, loading, selectMembership, logout } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!me) {
    router.replace("/login");
    return null;
  }

  const handleSelect = async (membershipId: string, roleCategory: string) => {
    setError("");
    setBusyId(membershipId);
    try {
      await selectMembership(membershipId);
      if (roleCategory === "TEACHER" || roleCategory === "TEACHING_ASSISTANT") {
        router.push("/teacher");
      } else if (roleCategory === "STUDENT") {
        router.push("/student/learn");
      } else {
        router.push("/institute");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not switch membership.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] px-4 py-12">
      <main id="main-content" className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-[#0B1324]">Select Workspace</h1>
            <p className="mt-1 text-sm text-[#475569]">
              Signed in as <span className="font-medium text-[#0B1324]">{me.user.email}</span>. Choose an authorized
              workspace below.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9]"
          >
            Sign Out
          </button>
        </div>

        {error ? (
          <div className="mb-4">
            <ErrorBanner message={error} />
          </div>
        ) : null}

        <div className="space-y-3">
          {me.user.is_platform_superadmin ? (
            <Link
              href="/platform"
              className="flex items-center justify-between rounded-lg border border-[#0F766E] bg-white p-4 hover:bg-[#F0FDFA]"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#0F172A] text-white">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0B1324]">Platform Super Admin Console</p>
                  <p className="text-xs text-[#475569]">Manage SaaS institutes, plans, quotas, and support grants</p>
                </div>
              </div>
              <StatusBadge label="PLATFORM" variant="info" />
            </Link>
          ) : null}

          {me.memberships.length === 0 && !me.user.is_platform_superadmin ? (
            <EmptyState
              title="No institute memberships assigned"
              description="Your account is verified but does not currently hold an active coaching institute membership. Ask an institute administrator to send an invitation."
            />
          ) : (
            me.memberships.map((m) => {
              const disabled = m.status !== "ACTIVE" || m.institute_status !== "ACTIVE" || busyId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelect(m.id, m.role_category)}
                  className="flex w-full items-center justify-between rounded-lg border border-[#CBD5E1] bg-white p-4 text-left hover:border-[#0F766E] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F1F5F9] text-[#0F172A]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#0B1324]">{m.institute_name}</p>
                      <p className="text-xs text-[#475569]">
                        Role: <span className="font-medium">{m.role_name}</span> &middot;{" "}
                        {m.all_branches_access ? "All branches" : `${m.branch_ids.length} assigned branch(es)`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={m.institute_status !== "ACTIVE" ? m.institute_status : m.status} />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
