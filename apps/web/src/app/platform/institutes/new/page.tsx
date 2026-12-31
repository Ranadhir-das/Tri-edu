"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorBanner } from "@/components/ui/StateViews";

interface PlanItem {
  id: string;
  code: string;
  name: string;
  default_max_branches: number;
  default_max_students: number;
  default_max_staff: number;
}

export default function NewInstitutePage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [currency, setCurrency] = useState("INR");
  const [planId, setPlanId] = useState("");
  const [maxBranches, setMaxBranches] = useState("5");
  const [maxStudents, setMaxStudents] = useState("1000");
  const [maxStaff, setMaxStaff] = useState("60");
  const [branchCode, setBranchCode] = useState("MAIN");
  const [branchName, setBranchName] = useState("Main Campus");
  const [branchCity, setBranchCity] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string[]> } | null>(null);
  const [created, setCreated] = useState<{
    instituteId: string;
    instituteName: string;
    inviteToken: string | null;
  } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ data: PlanItem[] }>("/api/v1/platform/plans");
        setPlans(res.data);
        if (res.data[0]) {
          setPlanId(res.data[0].id);
          setMaxBranches(String(res.data[0].default_max_branches));
          setMaxStudents(String(res.data[0].default_max_students));
          setMaxStaff(String(res.data[0].default_max_staff));
        }
      } catch {
        // handled on submit
      }
    })();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        data: {
          institute: { id: string; name: string };
          owner_invite_link_token: string | null;
        };
      }>("/api/v1/platform/institutes", {
        method: "POST",
        body: {
          name,
          slug,
          timezone,
          currency,
          plan_id: planId || null,
          max_branches: Number(maxBranches),
          max_students: Number(maxStudents),
          max_staff: Number(maxStaff),
          initial_branch_code: branchCode,
          initial_branch_name: branchName,
          initial_branch_city: branchCity,
          owner_email: ownerEmail.trim() || null,
          owner_full_name: ownerName,
        },
      });
      setCreated({
        instituteId: res.data.institute.id,
        instituteName: res.data.institute.name,
        inviteToken: res.data.owner_invite_link_token,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, fields: err.fieldErrors });
      } else {
        setError({ message: "Failed to provision institute." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell surface="platform">
      <PageHeader
        breadcrumbs={[
          { label: "Platform", href: "/platform" },
          { label: "Institutes", href: "/platform/institutes" },
          { label: "Onboard Institute" },
        ]}
        title="Onboard New Coaching Institute"
        description="Provision an isolated tenant with initial branch, all 10 built-in roles, manual SaaS plan quotas, and an optional owner invitation."
      />

      {created ? (
        <div className="max-w-2xl rounded-lg border border-[#BBF7D0] bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#166534]">
            Institute provisioned: {created.instituteName}
          </h2>
          <p className="text-sm text-[#525866]">
            PostgreSQL tenant boundaries, initial branch, subscription quotas, and all 10 built-in roles are active.
          </p>
          {created.inviteToken ? (
            <div className="rounded-lg border border-[#D8D7D1] bg-[#FBFAF8] p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                One-Time Owner Onboarding Link (copy &amp; deliver securely)
              </p>
              <code
                data-testid="owner-invite-link"
                className="mt-1.5 block break-all rounded bg-white p-2 font-mono text-xs text-[#14171A] border border-[#D8D7D1]"
              >
                /invite/{created.inviteToken}
              </code>
            </div>
          ) : null}
          <div className="flex gap-3 pt-2">
            <Link
              href={`/platform/institutes/${created.instituteId}`}
              className="rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
            >
              Open Institute Detail
            </Link>
            <Link
              href="/platform/institutes"
              className="rounded-lg border border-[#D8D7D1] bg-white px-4 py-2 text-sm font-medium text-[#14171A]"
            >
              Back to Directory
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
          {error ? <ErrorBanner message={error.message} /> : null}

          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">1. Institute Identity</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="inst-name" className="block text-sm font-medium text-[#14171A]">
                  Institute Name *
                </label>
                <input
                  id="inst-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) {
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/(^-|-$)/g, ""),
                      );
                    }
                  }}
                  placeholder="Apex Science Academy"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="inst-slug" className="block text-sm font-medium text-[#14171A]">
                  Unique Slug *
                </label>
                <input
                  id="inst-slug"
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="apex-science-academy"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                />
                {error?.fields?.slug ? (
                  <p className="mt-1 text-xs text-[#991B1B]">{error.fields.slug.join(" ")}</p>
                ) : null}
              </div>
              <div>
                <label htmlFor="inst-tz" className="block text-sm font-medium text-[#14171A]">
                  Timezone
                </label>
                <input
                  id="inst-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="inst-curr" className="block text-sm font-medium text-[#14171A]">
                  Currency (ISO 4217)
                </label>
                <input
                  id="inst-curr"
                  type="text"
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">2. Initial Branch &amp; Manual SaaS Plan Quotas</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="br-code" className="block text-sm font-medium text-[#14171A]">
                  Initial Branch Code *
                </label>
                <input
                  id="br-code"
                  type="text"
                  required
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value.toUpperCase())}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="br-name" className="block text-sm font-medium text-[#14171A]">
                  Initial Branch Name *
                </label>
                <input
                  id="br-name"
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="br-city" className="block text-sm font-medium text-[#14171A]">
                  City
                </label>
                <input
                  id="br-city"
                  type="text"
                  value={branchCity}
                  onChange={(e) => setBranchCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-4">
                <label htmlFor="plan-select" className="block text-sm font-medium text-[#14171A]">
                  SaaS Plan
                </label>
                <select
                  id="plan-select"
                  value={planId}
                  onChange={(e) => {
                    setPlanId(e.target.value);
                    const p = plans.find((x) => x.id === e.target.value);
                    if (p) {
                      setMaxBranches(String(p.default_max_branches));
                      setMaxStudents(String(p.default_max_students));
                      setMaxStaff(String(p.default_max_staff));
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="max-branches" className="block text-sm font-medium text-[#14171A]">
                  Max Branches
                </label>
                <input
                  id="max-branches"
                  type="number"
                  min={1}
                  value={maxBranches}
                  onChange={(e) => setMaxBranches(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 tabular-nums text-sm"
                />
              </div>
              <div>
                <label htmlFor="max-students" className="block text-sm font-medium text-[#14171A]">
                  Max Students
                </label>
                <input
                  id="max-students"
                  type="number"
                  min={10}
                  value={maxStudents}
                  onChange={(e) => setMaxStudents(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 tabular-nums text-sm"
                />
              </div>
              <div>
                <label htmlFor="max-staff" className="block text-sm font-medium text-[#14171A]">
                  Max Staff
                </label>
                <input
                  id="max-staff"
                  type="number"
                  min={1}
                  value={maxStaff}
                  onChange={(e) => setMaxStaff(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 tabular-nums text-sm"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#14171A]">3. Invite Institute Owner (Optional)</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="owner-name" className="block text-sm font-medium text-[#14171A]">
                  Owner Full Name
                </label>
                <input
                  id="owner-name"
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Dr. Ananya Rao"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="owner-email" className="block text-sm font-medium text-[#14171A]">
                  Owner Email
                </label>
                <input
                  id="owner-email"
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@academy.org"
                  className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          <div className="flex justify-end gap-3">
            <Link
              href="/platform/institutes"
              className="rounded-lg border border-[#D8D7D1] bg-white px-4 py-2 text-sm font-medium text-[#14171A]"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#1B439B] px-5 py-2 text-sm font-medium text-white hover:bg-[#15357A] disabled:opacity-60"
            >
              {busy ? "Provisioning..." : "Create Institute"}
            </button>
          </div>
        </form>
      )}
    </AppShell>
  );
}
