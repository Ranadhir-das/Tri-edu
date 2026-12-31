"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, GraduationCap, LogOut, Shield, Users } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiClientError } from "@/lib/api";
import { cleanDisplayName } from "@/lib/formatters";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

export default function SelectMembershipPage() {
  const router = useRouter();
  const { me, loading, selectMembership, logout } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F6F4] px-4 py-12">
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
      setError(err instanceof ApiClientError ? err.message : "Could not switch workspace.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F6F6F4] text-[#14171A]">
      <header className="shrink-0 border-b border-[#E6E5E0] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1B439B] text-xs font-extrabold text-white">
              TE
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[14px] font-bold text-[#14171A]">Tri - Edu</p>
              <p className="truncate text-[11px] text-[#717680]">Choose Workspace</p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#D8D7D1] bg-white px-3.5 text-xs font-semibold text-[#525866] transition-colors hover:bg-[#F6F6F4] hover:text-[#14171A]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main id="main-content" className="ed-scrollbar flex-1 min-h-0 overflow-y-auto px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <div className="mb-7">
            <h1 className="font-editorial text-2xl font-bold tracking-[-0.025em] text-[#14171A]">
              Choose a workspace
            </h1>
            <p className="mt-1.5 text-[13.5px] text-[#525866]">
              Signed in as <span className="font-semibold text-[#14171A]">{me.user.email}</span>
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
                className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E5E0] bg-white p-5 shadow-[0_1px_2px_rgba(20,23,26,0.03)] transition-colors hover:border-[#181B20]"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#181B20] text-white">
                    <Shield className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-[#14171A]">Platform Super Admin</p>
                    <p className="mt-0.5 text-xs text-[#525866]">
                      Manage institutes, SaaS plans, quotas, and audited support access
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-[#717680] transition-transform group-hover:translate-x-0.5 group-hover:text-[#14171A]" />
              </Link>
            ) : null}

            {me.memberships.length === 0 && !me.user.is_platform_superadmin ? (
              <EmptyState
                title="No institute workspaces assigned"
                description="Ask your coaching institute administrator to invite your email to a workspace."
              />
            ) : (
              me.memberships.map((m) => {
                const disabled = m.status !== "ACTIVE" || m.institute_status !== "ACTIVE" || busyId === m.id;
                const isTeacher = m.role_category === "TEACHER" || m.role_category === "TEACHING_ASSISTANT";
                const isStudent = m.role_category === "STUDENT";
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelect(m.id, m.role_category)}
                    className="group flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E5E0] bg-white p-5 text-left shadow-[0_1px_2px_rgba(20,23,26,0.03)] transition-colors hover:border-[#1B439B] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          isTeacher
                            ? "bg-[#EAF7F4] text-[#0F6B61]"
                            : isStudent
                              ? "bg-[#EEF3FF] text-[#1B439B]"
                              : "bg-[#F1F0EC] text-[#14171A]"
                        }`}
                      >
                        {isTeacher ? (
                          <Users className="h-5 w-5" />
                        ) : isStudent ? (
                          <GraduationCap className="h-5 w-5" />
                        ) : (
                          <Building2 className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-bold text-[#14171A]">
                          {cleanDisplayName(m.institute_name, m.institute_name)}
                        </p>
                        <p className="mt-0.5 text-xs text-[#525866]">
                          <span className="font-semibold text-[#14171A]">{m.role_name}</span> ·{" "}
                          {m.all_branches_access
                            ? "All branches"
                            : `${m.branch_ids.length} assigned branch${m.branch_ids.length === 1 ? "" : "es"}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <StatusBadge label={m.institute_status !== "ACTIVE" ? m.institute_status : m.status} />
                      <ArrowRight className="h-4 w-4 text-[#9CA3AF] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1B439B]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
