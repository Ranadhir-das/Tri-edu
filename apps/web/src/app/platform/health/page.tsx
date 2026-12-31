"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function PlatformHealthPage() {
  const [live, setLive] = useState<string>("checking");
  const [ready, setReady] = useState<{ status: string; database?: string }>({ status: "checking" });

  useEffect(() => {
    void (async () => {
      try {
        const l = await fetch("/health/live").then((r) => r.json());
        setLive(l.status || "error");
      } catch {
        setLive("error");
      }
      try {
        const rd = await fetch("/health/ready").then((r) => r.json());
        setReady(rd);
      } catch {
        setReady({ status: "error" });
      }
    })();
  }, []);

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[{ label: "Platform", href: "/platform" }, { label: "System Health" }]}
        title="Backend Health & Readiness Probes"
        description="Live verification of Django API liveness and PostgreSQL 18 connectivity."
      />
      <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
        <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
          <p className="text-xs uppercase text-[#717680]">API Liveness (/health/live)</p>
          <div className="mt-2">
            <StatusBadge label={live === "ok" ? "HEALTHY" : live} />
          </div>
        </div>
        <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5">
          <p className="text-xs uppercase text-[#717680]">Database Readiness (/health/ready)</p>
          <div className="mt-2 flex items-center gap-2">
            <StatusBadge label={ready.status} />
            {ready.database ? <span className="text-xs text-[#525866]">PostgreSQL: {ready.database}</span> : null}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
