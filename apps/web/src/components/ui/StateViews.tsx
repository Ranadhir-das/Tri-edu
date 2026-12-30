"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, ShieldAlert, Inbox, RefreshCw } from "lucide-react";

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-5 w-48 max-w-full rounded-lg bg-[#E2E8F0]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full rounded-lg bg-[#F1F5F9]" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-base font-semibold text-[#0B1324]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#475569]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  requestId,
  onRetry,
}: {
  message: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-sm text-[#991B1B]"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="break-words font-medium">{message}</p>
          {requestId ? (
            <p className="mt-0.5 break-all font-mono text-xs text-[#7F1D1D]">Request ID: {requestId}</p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-medium text-[#991B1B] transition-colors hover:bg-[#FEF2F2]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function PermissionDeniedView({
  contextLabel,
  returnHref = "/",
  returnLabel = "Return to your workspace",
}: {
  contextLabel?: string;
  returnHref?: string;
  returnLabel?: string;
}) {
  return (
    <div className="mx-auto my-6 max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6 text-center shadow-[0_1px_3px_rgba(15,23,42,0.06)] sm:p-8">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#991B1B]">403 — Access Denied</p>
      <h1 className="mt-1.5 text-xl font-semibold text-[#0B1324]">You do not have permission to view this page</h1>
      <p className="mt-2 text-sm leading-relaxed text-[#475569]">
        Access is enforced strictly by your verified server-side role and branch scope.
        {contextLabel ? ` Active context: ${contextLabel}.` : ""}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href={returnHref}
          className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59]"
        >
          {returnLabel}
        </Link>
        <Link
          href="/select-membership"
          className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1324] transition-colors hover:bg-[#F8FAFC]"
        >
          Switch Workspace
        </Link>
      </div>
    </div>
  );
}
