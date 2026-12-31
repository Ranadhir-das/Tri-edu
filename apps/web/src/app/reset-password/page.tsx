"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiRequest, ApiClientError } from "@/lib/api";
import { ErrorBanner } from "@/components/ui/StateViews";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "confirm" | "done">("request");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiRequest<{ data: { message: string } }>("/api/v1/auth/password-reset/request", {
        method: "POST",
        body: { email },
      });
      setMessage(res.data.message);
      setStep("confirm");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await apiRequest("/api/v1/auth/password-reset/confirm", {
        method: "POST",
        body: { token, new_password: newPassword },
      });
      setStep("done");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Reset failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F6F6F4] text-[#14171A]">
      <header className="shrink-0 border-b border-[#E6E5E0] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/login" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1B439B] text-xs font-bold text-white">
              TE
            </div>
            <span className="text-sm font-semibold text-[#14171A]">Tri - Edu</span>
          </Link>
          <Link href="/login" className="text-xs font-medium text-[#1B439B] hover:underline">
            Back to Sign In
          </Link>
        </div>
      </header>

      <main id="main-content" className="ed-scrollbar flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-6 shadow-[0_2px_10px_rgba(15,23,42,0.06)] sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight text-[#14171A]">Password Recovery</h1>
          {error ? (
            <div className="mt-4">
              <ErrorBanner message={error} />
            </div>
          ) : null}

          {step === "request" ? (
            <form onSubmit={handleRequest} className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-[#525866]">
                Enter your account email to request a password reset token.
              </p>
              <div>
                <label htmlFor="reset-email" className="block text-xs font-semibold uppercase tracking-wider text-[#374151]">
                  Email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-[#D8D7D1] px-3.5 py-2.5 text-sm focus:border-[#1B439B]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                {busy ? "Sending..." : "Request Reset"}
              </button>
            </form>
          ) : step === "confirm" ? (
            <form onSubmit={handleConfirm} className="mt-4 space-y-4">
              <p className="rounded-lg border border-[#C7D7FE] bg-[#EEF3FF] p-3 text-xs leading-relaxed text-[#1E3A8A]">
                {message}
              </p>
              <div>
                <label htmlFor="reset-token" className="block text-xs font-semibold uppercase tracking-wider text-[#374151]">
                  Reset Token
                </label>
                <input
                  id="reset-token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-[#D8D7D1] px-3.5 py-2.5 font-mono text-sm focus:border-[#1B439B]"
                />
              </div>
              <div>
                <label htmlFor="reset-new-password" className="block text-xs font-semibold uppercase tracking-wider text-[#374151]">
                  New Password (min 10 characters)
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-[#D8D7D1] px-3.5 py-2.5 text-sm focus:border-[#1B439B]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                {busy ? "Updating..." : "Set New Password"}
              </button>
            </form>
          ) : (
            <div className="mt-4 space-y-4">
              <p className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3.5 text-sm text-[#166534]">
                Your password has been updated and all prior sessions were revoked.
              </p>
              <Link
                href="/login"
                className="inline-flex w-full justify-center rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                Return to Sign In
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
