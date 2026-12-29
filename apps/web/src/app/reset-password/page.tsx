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
    <div className="flex min-h-screen flex-col justify-center bg-[#F7F8FA] px-4 py-12">
      <main id="main-content" className="mx-auto w-full max-w-md rounded-lg border border-[#CBD5E1] bg-white p-6">
        <h1 className="text-xl font-semibold text-[#0B1324]">Password Recovery</h1>
        {error ? (
          <div className="mt-4">
            <ErrorBanner message={error} />
          </div>
        ) : null}

        {step === "request" ? (
          <form onSubmit={handleRequest} className="mt-4 space-y-4">
            <p className="text-sm text-[#475569]">Enter your account email to request a password reset token.</p>
            <div>
              <label htmlFor="reset-email" className="block text-sm font-medium text-[#0B1324]">
                Email
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              {busy ? "Sending..." : "Request Reset"}
            </button>
          </form>
        ) : step === "confirm" ? (
          <form onSubmit={handleConfirm} className="mt-4 space-y-4">
            <p className="rounded-md border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-xs text-[#1E3A8A]">{message}</p>
            <div>
              <label htmlFor="reset-token" className="block text-sm font-medium text-[#0B1324]">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="reset-new-password" className="block text-sm font-medium text-[#0B1324]">
                New Password (min 10 characters)
              </label>
              <input
                id="reset-new-password"
                type="password"
                required
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              {busy ? "Updating..." : "Set New Password"}
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-[#166534]">
              Your password has been updated and all prior sessions were revoked.
            </p>
            <Link
              href="/login"
              className="inline-block rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Return to Sign In
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
