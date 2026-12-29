"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, LoadingSkeleton } from "@/components/ui/StateViews";

interface BranchRow {
  id: string;
  code: string;
  name: string;
  city: string;
}

export default function TeacherDashboardPage() {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !me) {
      router.replace("/login");
      return;
    }
    if (!loading && me && !me.active_membership) {
      router.replace("/select-membership");
      return;
    }
    if (me?.active_membership) {
      void (async () => {
        try {
          const res = await apiRequest<PaginatedResponse<BranchRow>>("/api/v1/institutes/current/branches");
          setBranches(res.data);
        } catch {
          setBranches([]);
        } finally {
          setFetching(false);
        }
      })();
    }
  }, [loading, me, router]);

  if (loading || fetching || !me?.active_membership) {
    return (
      <AppShell surface="teacher">
        <LoadingSkeleton rows={4} />
      </AppShell>
    );
  }

  return (
    <AppShell surface="teacher">
      <PageHeader
        breadcrumbs={[{ label: me.active_membership.institute_name }, { label: "Teacher Workspace" }]}
        title={`Welcome, ${me.user.full_name}`}
        description="Your authenticated faculty workspace. Only authorized institute and branch context is visible here."
        action={
          <Link
            href="/select-membership"
            className="rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0B1324] hover:border-[#0F766E]"
          >
            Switch Institute
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-[#CBD5E1] bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0B1324]">Assigned Context</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#475569]">Institute</dt>
              <dd className="font-medium text-[#0B1324]">{me.active_membership.institute_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#475569]">Role</dt>
              <dd>
                <StatusBadge label={me.active_membership.role_name} variant="info" />
              </dd>
            </div>
            <div>
              <dt className="text-[#475569]">Authorized Branch(es)</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {branches.length > 0 ? (
                  branches.map((b) => (
                    <span
                      key={b.id}
                      className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-[#0B1324]"
                    >
                      {b.name} ({b.code})
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#64748B]">All branches</span>
                )}
              </dd>
            </div>
          </dl>
        </section>

        <div className="space-y-4 lg:col-span-2">
          <div id="gate-f">
            <EmptyState
              title="No classes scheduled yet (Gate F Academic Module)"
              description="Timetables, assigned batches, physical/hybrid class sessions, and student attendance registers will appear here once Gate F academic modules are enabled. Zero synthetic classes or fake statistics are rendered."
            />
          </div>
          <div id="gate-g">
            <EmptyState
              title="Resources, homework & assessments (Gate G LMS Module)"
              description="Study notes, homework submission reviews, and examination grading queues activate in Gate G."
            />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
