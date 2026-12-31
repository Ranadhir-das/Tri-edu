"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, ShieldAlert, Inbox, RefreshCw } from "lucide-react";

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse space-y-3.5 rounded-2xl border border-[#E6E5E0] bg-white p-6"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-5 w-48 max-w-full rounded-lg bg-[#EAE9E4]" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 w-full rounded-xl bg-[#F3F2EE]" />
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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8D7D1] bg-white px-6 py-12 text-center">
      <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-xl bg-[#F6F6F4] text-[#717680]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="text-[15px] font-semibold text-[#14171A]">{title}</h2>
      <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-[#525866]">{description}</p>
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
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3.5 text-[13.5px] text-[#B91C1C]"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="break-words font-medium">{message}</p>
          {requestId ? (
            <p className="mt-0.5 break-all font-mono text-xs text-[#991B1B]">Request ID: {requestId}</p>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2]"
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
  returnLabel = "Return to workspace",
}: {
  contextLabel?: string;
  returnHref?: string;
  returnLabel?: string;
}) {
  return (
    <div className="mx-auto my-8 max-w-lg rounded-2xl border border-[#E6E5E0] bg-white p-8 text-center shadow-[0_1px_2px_rgba(20,23,26,0.03)]">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-xs font-semibold text-[#B91C1C]">403 — Access Denied</p>
      <h1 className="mt-1.5 font-editorial text-xl font-bold text-[#14171A]">
        You do not have permission to view this page
      </h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-[#525866]">
        Access is verified against your active role and branch scope.
        {contextLabel ? ` Active context: ${contextLabel}.` : ""}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <Link
          href={returnHref}
          className="rounded-xl bg-[#1B439B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15357A]"
        >
          {returnLabel}
        </Link>
        <Link
          href="/select-membership"
          className="rounded-xl border border-[#D8D7D1] bg-white px-4 py-2.5 text-sm font-medium text-[#14171A] transition-colors hover:bg-[#F6F6F4]"
        >
          Switch Workspace
        </Link>
      </div>
    </div>
  );
}
