"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiRequest, ApiClientError } from "@/lib/api";
import { ErrorBanner, LoadingSkeleton } from "@/components/ui/StateViews";

interface InviteInfo {
  email: string;
  full_name: string;
  institute_name: string | null;
  role_name: string | null;
  expires_at: string;
}

export default function AcceptInvitationPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params?.token || "";

  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<{ message: string; fieldErrors?: Record<string, string[]> } | null>(null);

  useEffect(() => {
    if (!token) return;
    void (async () => {
      try {
        const res = await apiRequest<{ data: InviteInfo }>(`/api/v1/auth/invitations/${token}`);
        setInvite(res.data);
        setFullName(res.data.full_name || "");
      } catch (err) {
        if (err instanceof ApiClientError) {
          setError({ message: err.message });
        } else {
          setError({ message: "Unable to load invitation." });
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/auth/invitations/${token}/accept`, {
        method: "POST",
        body: { full_name: fullName, password },
      });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, fieldErrors: err.fieldErrors });
      } else {
        setError({ message: "Could not complete invitation." });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F7F8FA] px-4 py-12">
      <main id="main-content" className="mx-auto w-full max-w-md">
        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : done ? (
          <div className="rounded-lg border border-[#BBF7D0] bg-white p-6">
            <h1 className="text-lg font-semibold text-[#166534]">Invitation accepted</h1>
            <p className="mt-2 text-sm text-[#475569]">
              Your account and institute membership are now active. Sign in with your email and new password.
            </p>
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="mt-5 w-full rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Proceed to Sign In
            </button>
          </div>
        ) : !invite ? (
          <div className="space-y-4">
            <ErrorBanner message={error?.message || "This invitation link is invalid or expired."} />
            <Link href="/login" className="text-sm font-medium text-[#0F766E] hover:underline">
              Return to sign in
            </Link>
          </div>
        ) : (
          <div className="rounded-lg border border-[#CBD5E1] bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">Workspace Invitation</p>
            <h1 className="mt-1 text-xl font-semibold text-[#0B1324]">
              Join {invite.institute_name || "EdTech Platform"}
            </h1>
            <p className="mt-1 text-sm text-[#475569]">
              Invited as <strong className="text-[#0B1324]">{invite.role_name || "Member"}</strong> ({invite.email}).
            </p>

            {error ? (
              <div className="mt-4">
                <ErrorBanner message={error.message} />
              </div>
            ) : null}

            <form onSubmit={handleAccept} className="mt-5 space-y-4">
              <div>
                <label htmlFor="fullName" className="block text-sm font-medium text-[#0B1324]">
                  Full Name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="newPassword" className="block text-sm font-medium text-[#0B1324]">
                  Create Password (minimum 10 characters)
                </label>
                <input
                  id="newPassword"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm"
                />
                {error?.fieldErrors?.password ? (
                  <p className="mt-1 text-xs text-[#991B1B]">{error.fieldErrors.password.join(" ")}</p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                {busy ? "Activating membership..." : "Accept Invitation & Activate Account"}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
