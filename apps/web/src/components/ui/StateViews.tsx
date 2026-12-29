"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, ShieldAlert, Inbox, RefreshCw } from "lucide-react";

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 rounded-lg border border-[#E2E8F0] bg-white p-5" aria-busy="true" aria-label="Loading">
      <div className="h-5 w-48 rounded bg-[#E2E8F0]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 w-full rounded bg-[#F1F5F9]" />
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
    <div className="flex flex-col items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-6 py-12 text-center">
      <Inbox className="mb-3 h-8 w-8 text-[#64748B]" aria-hidden="true" />
      <h2 className="text-base font-semibold text-[#0B1324]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[#475569]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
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
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">{message}</p>
          {requestId ? <p className="mt-0.5 font-mono text-xs text-[#7F1D1D]">Request ID: {requestId}</p> : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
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
    <div className="mx-auto max-w-lg rounded-lg border border-[#CBD5E1] bg-white p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-[#FEF2F2] text-[#991B1B]">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#991B1B]">403 — Access Denied</p>
      <h1 className="mt-1 text-xl font-semibold text-[#0B1324]">You do not have permission to view this page</h1>
      <p className="mt-2 text-sm text-[#475569]">
        Access is enforced strictly by your verified server-side role and branch scope.
        {contextLabel ? ` Active context: ${contextLabel}.` : ""}
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link
          href={returnHref}
          className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
        >
          {returnLabel}
        </Link>
        <Link
          href="/select-membership"
          className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1324] hover:bg-[#F1F5F9]"
        >
          Switch Workspace
        </Link>
      </div>
    </div>
  );
}
