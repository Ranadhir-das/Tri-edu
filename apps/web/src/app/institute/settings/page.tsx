"use client";

import React, { useEffect, useState } from "react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

export default function InstituteSettingsPage() {
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [currency, setCurrency] = useState("INR");
  const [requireMfa, setRequireMfa] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{
          data: {
            institute: { name: string; timezone: string; currency: string };
            settings: { require_staff_mfa: boolean };
          };
        }>("/api/v1/institutes/current");
        setName(res.data.institute.name);
        setTimezone(res.data.institute.timezone);
        setCurrency(res.data.institute.currency);
        setRequireMfa(res.data.settings.require_staff_mfa);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Failed to load settings.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaved("");
    try {
      await apiRequest("/api/v1/institutes/current", {
        method: "PATCH",
        body: { name, timezone, currency, settings: { require_staff_mfa: requireMfa } },
      });
      setSaved("Institute settings saved and recorded in tenant audit log.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save settings.");
    }
  };

  return (
    <AppShell surface="institute">
      <PageHeader
        breadcrumbs={[{ label: "Institute", href: "/institute" }, { label: "Settings" }]}
        title="Institute Profile & Settings"
        description="Configure institute display details, timezone, currency, and administrative security defaults."
      />
      {error ? <ErrorBanner message={error} /> : null}
      {saved ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {saved}
        </div>
      ) : null}
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <form onSubmit={handleSave} className="max-w-xl rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 space-y-4">
          <div>
            <label htmlFor="set-name" className="block text-sm font-medium text-[#14171A]">
              Institute Display Name
            </label>
            <input
              id="set-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-tz" className="block text-sm font-medium text-[#14171A]">
                Timezone
              </label>
              <input
                id="set-tz"
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="set-curr" className="block text-sm font-medium text-[#14171A]">
                Currency
              </label>
              <input
                id="set-curr"
                type="text"
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-lg border border-[#D8D7D1] px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-[#374151]">
            <input type="checkbox" checked={requireMfa} onChange={(e) => setRequireMfa(e.target.checked)} />
            Require MFA for privileged administrative staff
          </label>
          <button
            type="submit"
            className="rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white hover:bg-[#15357A]"
          >
            Save Changes
          </button>
        </form>
      )}
    </AppShell>
  );
}
