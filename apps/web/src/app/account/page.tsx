"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface SessionItem {
  id: string;
  client_type: string;
  device_name: string;
  ip_address: string | null;
  expires_at: string;
  created_at: string;
  is_current: boolean;
}

export default function AccountSecurityPage() {
  const router = useRouter();
  const { me, loading, refreshMe } = useAuth();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    provisioning_uri: string;
    recovery_codes: string[];
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: SessionItem[] }>("/api/v1/me/sessions");
      setSessions(res.data);
    } catch {
      // Handled by auth guard
    }
  }, []);

  useEffect(() => {
    if (!loading && !me) {
      router.replace("/login");
      return;
    }
    if (!me) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: SessionItem[] }>("/api/v1/me/sessions");
        if (active) setSessions(res.data);
      } catch {
        // Handled by auth guard
      }
    })();
    return () => {
      active = false;
    };
  }, [loading, me, router]);

  if (loading || !me) {
    return (
      <div className="mx-auto max-w-3xl p-6 sm:p-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  const roleCat = me.active_membership?.role_category;
  const surface =
    me.user.is_platform_superadmin && !me.active_membership
      ? "platform"
      : roleCat === "TEACHER" || roleCat === "TEACHING_ASSISTANT"
        ? "teacher"
        : roleCat === "STUDENT"
          ? "student"
          : "institute";

  const handleInitMfa = async () => {
    setError("");
    setStatusMsg("");
    try {
      const res = await apiRequest<{
        data: { secret: string; provisioning_uri: string; recovery_codes: string[] };
      }>("/api/v1/auth/mfa/setup", { method: "POST" });
      setMfaSetup(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not initiate MFA setup.");
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await apiRequest("/api/v1/auth/mfa/confirm", {
        method: "POST",
        body: { code: totpCode },
      });
      setStatusMsg("Multi-factor authentication is now enabled and active on your account.");
      setMfaSetup(null);
      setTotpCode("");
      await refreshMe();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Invalid TOTP verification code.");
    }
  };

  const handleRevokeSession = async (id: string) => {
    await apiRequest(`/api/v1/me/sessions/${id}`, { method: "DELETE" });
    await loadSessions();
  };

  const handleLogoutAll = async () => {
    await apiRequest("/api/v1/auth/logout-all", { method: "POST" });
    router.push("/login");
  };

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[{ label: "Account" }, { label: "Security & Sessions" }]}
        title="Account, MFA & Active Sessions"
        description="Manage your multi-factor authentication device and revoke active browser or mobile sessions."
      />

      {error ? (
        <div className="mb-5">
          <ErrorBanner message={error} />
        </div>
      ) : null}
      {statusMsg ? (
        <div className="mb-5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {statusMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#14171A]">Multi-Factor Authentication (TOTP)</h2>
            <StatusBadge
              label={me.user.mfa_enabled ? "ENABLED" : "NOT CONFIGURED"}
              variant={me.user.mfa_enabled ? "success" : "warning"}
            />
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#525866]">
            Required for platform operators and institute administrators. Compatible with standard RFC 6238 TOTP apps.
          </p>

          {!mfaSetup ? (
            <button
              type="button"
              onClick={handleInitMfa}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#15357A]"
            >
              <ShieldCheck className="h-4 w-4" />
              {me.user.mfa_enabled ? "Reconfigure TOTP Device" : "Enable TOTP MFA"}
            </button>
          ) : (
            <div className="mt-5 space-y-4 rounded-xl border border-[#E6E5E0] bg-[#FBFAF8] p-4">
              <div>
                <p className="text-xs font-semibold text-[#525866]">Manual TOTP Secret</p>
                <p className="mt-1.5 break-all rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 font-mono text-xs text-[#14171A]">
                  {mfaSetup.secret}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#525866]">Single-Use Recovery Codes (save securely)</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono text-xs">
                  {mfaSetup.recovery_codes.map((c) => (
                    <span key={c} className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1.5 text-center">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <form onSubmit={handleConfirmMfa} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="flex-1 rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 font-mono text-sm focus:border-[#1B439B]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#1B439B] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#15357A]"
                >
                  Confirm
                </button>
              </form>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#14171A]">Active Sessions</h2>
            <button
              type="button"
              onClick={handleLogoutAll}
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#991B1B] transition-colors hover:bg-[#FEE2E2]"
            >
              Sign Out All Devices
            </button>
          </div>
          <div className="mt-4 divide-y divide-[#E6E5E0]">
            {sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#14171A]">{s.device_name || s.client_type}</span>
                    {s.is_current ? <StatusBadge label="CURRENT" variant="success" /> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-[#717680] tabular-nums">
                    {s.client_type} &middot; IP {s.ip_address || "local"} &middot; Created{" "}
                    {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                {!s.is_current ? (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#D8D7D1] px-2.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FBFAF8]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
