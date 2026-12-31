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
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F6F6F4] text-[#14171A]">
      <header className="shrink-0 border-b border-[#E6E5E0] bg-white px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1B439B] text-xs font-bold text-white">
              TE
            </div>
            <span className="text-sm font-semibold text-[#14171A]">Tri - Edu</span>
          </div>
          <Link href="/login" className="text-xs font-medium text-[#1B439B] hover:underline">
            Sign In
          </Link>
        </div>
      </header>

      <main id="main-content" className="ed-scrollbar flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto px-4 py-8">
        <div className="w-full max-w-md">
          {loading ? (
            <LoadingSkeleton rows={3} />
          ) : done ? (
            <div className="rounded-xl border border-[#BBF7D0] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.06)] sm:p-8">
              <h1 className="text-lg font-semibold text-[#166534]">Invitation accepted</h1>
              <p className="mt-2 text-sm leading-relaxed text-[#525866]">
                Your account and institute membership are now active. Sign in with your email and new password.
              </p>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="mt-5 w-full rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
              >
                Proceed to Sign In
              </button>
            </div>
          ) : !invite ? (
            <div className="space-y-4">
              <ErrorBanner message={error?.message || "This invitation link is invalid or expired."} />
              <Link href="/login" className="inline-block text-sm font-medium text-[#1B439B] hover:underline">
                Return to sign in
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-6 shadow-[0_2px_10px_rgba(15,23,42,0.06)] sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1B439B]">Workspace Invitation</p>
              <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-[#14171A]">
                Join {invite.institute_name || "Tri - Edu"}
              </h1>
              <p className="mt-1 text-sm text-[#525866]">
                Invited as <strong className="text-[#14171A]">{invite.role_name || "Member"}</strong> ({invite.email}).
              </p>

              {error ? (
                <div className="mt-4">
                  <ErrorBanner message={error.message} />
                </div>
              ) : null}

              <form onSubmit={handleAccept} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="fullName" className="block text-xs font-semibold uppercase tracking-wider text-[#374151]">
                    Full Name
                  </label>
                  <input
                    id="fullName"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1.5 block w-full rounded-lg border border-[#D8D7D1] px-3.5 py-2.5 text-sm focus:border-[#1B439B]"
                  />
                </div>

                <div>
                  <label htmlFor="newPassword" className="block text-xs font-semibold uppercase tracking-wider text-[#374151]">
                    Create Password (minimum 10 characters)
                  </label>
                  <input
                    id="newPassword"
                    type="password"
                    required
                    minLength={10}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 block w-full rounded-lg border border-[#D8D7D1] px-3.5 py-2.5 text-sm focus:border-[#1B439B]"
                  />
                  {error?.fieldErrors?.password ? (
                    <p className="mt-1 text-xs text-[#991B1B]">{error.fieldErrors.password.join(" ")}</p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A] disabled:opacity-60"
                >
                  {busy ? "Activating membership..." : "Accept Invitation & Activate Account"}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
