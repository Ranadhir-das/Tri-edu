"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Lock, ShieldCheck } from "lucide-react";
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
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F7F8FA] text-[#111827]">
      {/* Fixed Editorial Brand Header */}
      <header className="shrink-0 border-b border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1D4ED8] font-editorial text-sm font-semibold text-[#FAF8F3]">
              TE
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-[#111827]">Tri - Edu</p>
              <p className="text-[11px] text-[#6B7280]">Academic Operations &amp; Live Classrooms</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/downloads/tri-edu-student-v1.1.0.apk"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#1B439B] hover:bg-[#EEF3FF]"
            >
              <Download className="h-3.5 w-3.5 text-[#1B439B]" />
              <span className="hidden sm:inline">Student APK (v1.1.0)</span>
              <span className="sm:hidden">Student APK</span>
            </a>
            <a
              href="/downloads/tri-edu-parent-v1.1.0.apk"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F6B61]/30 bg-[#EAF7F4] px-2.5 py-1.5 text-xs font-semibold text-[#0F6B61] transition-colors hover:bg-[#D5F0E8]"
            >
              <Download className="h-3.5 w-3.5 text-[#0F6B61]" />
              <span className="hidden sm:inline">Parent APK (v1.1.0)</span>
              <span className="sm:hidden">Parent APK</span>
            </a>
          </div>
        </div>
      </header>

      {/* Scrollable Auth Surface */}
      <main
        id="main-content"
        className="ed-scrollbar flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto px-4 py-8 sm:py-12"
      >
        <div className="w-full max-w-[420px] space-y-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 sm:p-8">
            {!mfaStep ? (
              <>
                <div className="mb-6">
                  <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#111827]">
                    Sign in to your workspace
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
                    Enter your institute email to access your administrator, faculty, or student desk.
                  </p>
                </div>

                {error ? (
                  <div className="mb-5">
                    <ErrorBanner message={error.message} requestId={error.requestId} />
                  </div>
                ) : null}

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="email"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#4B5563]"
                    >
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
                      className="mt-1.5 block w-full rounded-lg border border-[#D6D1C4] bg-[#F9FAFB]/60 px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] transition-colors focus:border-[#1D4ED8] focus:bg-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="password"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#4B5563]"
                      >
                        Password
                      </label>
                      <Link href="/reset-password" className="text-xs font-medium text-[#1D4ED8] hover:underline">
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
                      className="mt-1.5 block w-full rounded-lg border border-[#D6D1C4] bg-[#F9FAFB]/60 px-3.5 py-2.5 text-sm text-[#111827] transition-colors focus:border-[#1D4ED8] focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-[#FAF8F3] transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Signing in..." : "Sign in"}
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="mb-6">
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-md border border-[#C5DDD0] bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#1D4ED8]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Multi-Factor Verification Required
                  </div>
                  <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#111827]">
                    Enter verification code
                  </h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
                    Enter the 6-digit code from your authenticator app or a single-use recovery code.
                  </p>
                </div>

                {error ? (
                  <div className="mb-5">
                    <ErrorBanner message={error.message} requestId={error.requestId} />
                  </div>
                ) : null}

                <form onSubmit={handleMfaVerify} className="space-y-4">
                  <div>
                    <label
                      htmlFor="mfa-code"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#4B5563]"
                    >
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
                      className="mt-1.5 block w-full rounded-lg border border-[#D6D1C4] bg-white px-3.5 py-2.5 font-mono text-sm text-[#111827] focus:border-[#1D4ED8]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    {busy ? "Verifying..." : "Verify & Continue"}
                  </button>
                </form>
              </>
            )}

            <div className="mt-6 border-t border-[#ECE8DF] pt-4 text-xs leading-relaxed text-[#6B7280]">
              HttpOnly cookie authentication · CSRF protected · Strict institute isolation
            </div>
          </div>
        </div>
      </main>

      <footer className="shrink-0 border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5 text-center text-[11px] text-[#6B7280] sm:px-6">
        Tri - Edu · Coaching ERP, LMS &amp; Live Classrooms
      </footer>
    </div>
  );
}
