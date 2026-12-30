"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, LogOut, Shield } from "lucide-react";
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
      <div className="flex min-h-dvh items-center justify-center bg-[#F7F8FA] px-4 py-12">
        <div className="w-full max-w-2xl">
          <LoadingSkeleton rows={4} />
        </div>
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
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F7F8FA] text-[#111827]">
      {/* Fixed Header */}
      <header className="shrink-0 border-b border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] text-xs font-bold text-white">
              TE
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-[#111827]">Tri - Edu</p>
              <p className="truncate text-[11px] text-[#6B7280]">Workspace &amp; Role Switcher</p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      {/* Scrollable Workspace Selection Area */}
      <main id="main-content" className="ed-scrollbar flex-1 min-h-0 overflow-y-auto px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-2xl">
          <div className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-[#111827] sm:text-2xl">Select Workspace</h1>
            <p className="mt-1 text-sm text-[#4B5563]">
              Signed in as <span className="font-semibold text-[#111827]">{me.user.email}</span>. Choose an authorized
              workspace below.
            </p>
          </div>

          {error ? (
            <div className="mb-5">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          <div className="space-y-3">
            {me.user.is_platform_superadmin ? (
              <Link
                href="/platform"
                className="group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1D4ED8] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:bg-[#EFF6FF]/60 sm:p-5"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#111827] text-white">
                    <Shield className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827]">Platform Super Admin Console</p>
                    <p className="mt-0.5 text-xs text-[#4B5563]">
                      Manage SaaS institutes, plans, quotas, and support grants
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge label="PLATFORM" variant="info" />
                  <ArrowRight className="h-4 w-4 text-[#1D4ED8] transition-transform group-hover:translate-x-0.5" />
                </div>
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
                    className="group flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/40 disabled:cursor-not-allowed disabled:opacity-60 sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] transition-colors group-hover:border-[#BFDBFE] group-hover:bg-[#EFF6FF] group-hover:text-[#1D4ED8]">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#111827]">{m.institute_name}</p>
                        <p className="mt-0.5 text-xs text-[#4B5563]">
                          Role: <span className="font-medium text-[#111827]">{m.role_name}</span> &middot;{" "}
                          {m.all_branches_access ? "All branches" : `${m.branch_ids.length} assigned branch(es)`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge label={m.institute_status !== "ACTIVE" ? m.institute_status : m.status} />
                      <ArrowRight className="h-4 w-4 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D4ED8]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </main>

      {/* Fixed Slim Footer */}
      <footer className="shrink-0 border-t border-[#E5E7EB] bg-white px-4 py-2.5 text-center text-[11px] text-[#6B7280] sm:px-6">
        Server-validated membership isolation · Switch roles anytime without leaking cross-tenant sessions
      </footer>
    </div>
  );
}
