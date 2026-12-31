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
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F6F6F4] text-[#14171A]">
      <header className="shrink-0 border-b border-[#E6E5E0] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1B439B] text-xs font-extrabold tracking-tight text-white">
              TE
            </div>
            <div className="leading-tight">
              <p className="text-[14px] font-bold tracking-tight text-[#14171A]">Tri - Edu</p>
              <p className="text-[11px] text-[#717680]">Coaching ERP, LMS &amp; Live Classes</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/downloads/tri-edu-student-v1.1.0.apk"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#D8D7D1] bg-white px-3 text-xs font-semibold text-[#14171A] transition-colors hover:border-[#1B439B] hover:text-[#1B439B]"
            >
              <Download className="h-3.5 w-3.5 text-[#1B439B]" />
              <span className="hidden sm:inline">Student App (v1.1.0)</span>
              <span className="sm:hidden">Student</span>
            </a>
            <a
              href="/downloads/tri-edu-parent-v1.1.0.apk"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#0F6B61]/30 bg-[#EAF7F4] px-3 text-xs font-semibold text-[#0F6B61] transition-colors hover:bg-[#D7EFE9]"
            >
              <Download className="h-3.5 w-3.5 text-[#0F6B61]" />
              <span className="hidden sm:inline">Parent App (v1.1.0)</span>
              <span className="sm:hidden">Parent</span>
            </a>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="ed-scrollbar flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto px-4 py-10"
      >
        <div className="w-full max-w-[420px]">
          <div className="rounded-2xl border border-[#E6E5E0] bg-white p-7 shadow-[0_2px_10px_rgba(20,23,26,0.04)] sm:p-8">
            {!mfaStep ? (
              <>
                <div className="mb-6">
                  <h1 className="font-editorial text-[24px] font-bold tracking-[-0.025em] text-[#14171A]">
                    Sign in to Tri - Edu
                  </h1>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#525866]">
                    Enter your institute email to open your coaching center, faculty, or student workspace.
                  </p>
                </div>

                {error ? (
                  <div className="mb-5">
                    <ErrorBanner message={error.message} requestId={error.requestId} />
                  </div>
                ) : null}

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="email" className="block text-[13px] font-semibold text-[#14171A]">
                      Email address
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
                      className="mt-1.5 block h-11 w-full rounded-xl border border-[#D8D7D1] bg-[#FBFAF8] px-3.5 text-sm text-[#14171A] placeholder:text-[#9CA3AF] focus:bg-white"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="password" className="block text-[13px] font-semibold text-[#14171A]">
                        Password
                      </label>
                      <Link href="/reset-password" className="text-xs font-semibold text-[#1B439B] hover:underline">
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
                      placeholder="Enter your password"
                      className="mt-1.5 block h-11 w-full rounded-xl border border-[#D8D7D1] bg-[#FBFAF8] px-3.5 text-sm text-[#14171A] placeholder:text-[#9CA3AF] focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1B439B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#15357A] disabled:opacity-60"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Signing in..." : "Sign in"}
                  </button>
                </form>
              </>
            ) : (
              <>
                <div className="mb-6">
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#C7D7FE] bg-[#EEF3FF] px-3 py-1 text-xs font-semibold text-[#1B439B]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Two-factor verification
                  </div>
                  <h1 className="font-editorial text-2xl font-bold tracking-[-0.025em] text-[#14171A]">
                    Enter verification code
                  </h1>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#525866]">
                    Enter the 6-digit code from your authenticator app or a recovery code.
                  </p>
                </div>

                {error ? (
                  <div className="mb-5">
                    <ErrorBanner message={error.message} requestId={error.requestId} />
                  </div>
                ) : null}

                <form onSubmit={handleMfaVerify} className="space-y-4">
                  <div>
                    <label htmlFor="mfa-code" className="block text-[13px] font-semibold text-[#14171A]">
                      Verification code
                    </label>
                    <input
                      id="mfa-code"
                      name="code"
                      type="text"
                      required
                      autoFocus
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456"
                      className="mt-1.5 block h-11 w-full rounded-xl border border-[#D8D7D1] bg-white px-3.5 font-mono text-sm text-[#14171A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-11 w-full rounded-xl bg-[#1B439B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#15357A] disabled:opacity-60"
                  >
                    {busy ? "Verifying..." : "Verify & Continue"}
                  </button>
                </form>
              </>
            )}

            <p className="mt-6 border-t border-[#EFEFED] pt-4 text-center text-xs text-[#868C98]">
              Protected session · Role-based access · Institute data isolation
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
