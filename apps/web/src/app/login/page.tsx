"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock } from "lucide-react";
import { apiRequest, ApiClientError, setCsrfTokenHint } from "@/lib/api";
import { useAuth, MePayload } from "@/lib/auth-context";
import { ErrorBanner } from "@/components/ui/StateViews";

interface LoginResponse {
  data: MePayload & { mfa_required: boolean; csrf_token?: string };
}

export default function LoginPage() {
  const router = useRouter();
  const { refreshMe } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  const routeAfterAuth = (payload: MePayload) => {
    if (payload.user.is_platform_superadmin && !payload.active_membership) {
      router.push("/platform");
      return;
    }
    if (payload.active_membership) {
      const cat = payload.active_membership.role_category;
      if (cat === "TEACHER" || cat === "TEACHING_ASSISTANT") {
        router.push("/teacher");
        return;
      }
      if (cat === "STUDENT") {
        router.push("/student/learn");
        return;
      }
      router.push("/institute");
      return;
    }
    router.push("/select-membership");
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password, device_name: "Web Browser" },
      });
      if (res.data.csrf_token) setCsrfTokenHint(res.data.csrf_token);
      if (res.data.mfa_required && !res.data.mfa_verified) {
        setMfaStep(true);
        return;
      }
      const me = (await refreshMe()) ?? res.data;
      routeAfterAuth(me);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId });
      } else {
        setError({ message: "Unable to reach the authentication service." });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/v1/auth/mfa/verify", {
        method: "POST",
        body: { code: mfaCode },
      });
      const me = await refreshMe();
      if (me) routeAfterAuth(me);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId });
      } else {
        setError({ message: "MFA verification failed." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F7F8FA] px-4 py-12">
      <main id="main-content" className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F172A] text-sm font-bold text-white">
            EP
          </div>
          <div>
            <p className="text-base font-semibold text-[#0B1324]">EdTech Platform</p>
            <p className="text-xs text-[#64748B]">Multi-Tenant Coaching ERP &amp; Classroom Operations</p>
          </div>
        </div>

        <div className="rounded-lg border border-[#CBD5E1] bg-white p-6">
          {!mfaStep ? (
            <>
              <div className="mb-5">
                <h1 className="text-xl font-semibold text-[#0B1324]">Sign in to your workspace</h1>
                <p className="mt-1 text-sm text-[#475569]">
                  Platform administrators, institute staff, and faculty sign in with their verified email.
                </p>
              </div>

              {error ? (
                <div className="mb-4">
                  <ErrorBanner message={error.message} requestId={error.requestId} />
                </div>
              ) : null}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-[#0B1324]">
                    Work Email
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@institute.org"
                    className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1324] placeholder:text-[#94A3B8] focus:border-[#0F766E]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className="block text-sm font-medium text-[#0B1324]">
                      Password
                    </label>
                    <Link href="/reset-password" className="text-xs font-medium text-[#0F766E] hover:underline">
                      Forgot password?
                    </Link>
                  </div>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1324] focus:border-[#0F766E]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  {busy ? "Signing in..." : "Sign in"}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-5">
                <div className="mb-2 inline-flex items-center gap-1.5 rounded-md bg-[#F0FDFA] px-2.5 py-1 text-xs font-medium text-[#115E59]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Multi-Factor Verification Required
                </div>
                <h1 className="text-xl font-semibold text-[#0B1324]">Enter verification code</h1>
                <p className="mt-1 text-sm text-[#475569]">
                  Enter the 6-digit code from your authenticator app or a single-use recovery code.
                </p>
              </div>

              {error ? (
                <div className="mb-4">
                  <ErrorBanner message={error.message} requestId={error.requestId} />
                </div>
              ) : null}

              <form onSubmit={handleMfaVerify} className="space-y-4">
                <div>
                  <label htmlFor="mfa-code" className="block text-sm font-medium text-[#0B1324]">
                    Authenticator or Recovery Code
                  </label>
                  <input
                    id="mfa-code"
                    name="code"
                    type="text"
                    required
                    autoFocus
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456 or XXXX-XXXX"
                    className="mt-1 block w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-sm text-[#0B1324]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-md bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
                >
                  {busy ? "Verifying..." : "Verify & Continue"}
                </button>
              </form>
            </>
          )}

          <div className="mt-5 border-t border-[#E2E8F0] pt-4 text-xs text-[#64748B]">
            Protected by server-enforced HttpOnly sessions, CSRF verification, and PostgreSQL tenant isolation.
          </div>
        </div>
      </main>
    </div>
  );
}
