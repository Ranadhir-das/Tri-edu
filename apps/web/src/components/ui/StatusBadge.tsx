"use client";

import React from "react";
import { formatFriendlyStatus } from "@/lib/formatters";

type Variant = "success" | "warning" | "danger" | "info" | "neutral";

const STYLES: Record<Variant, { box: string; dot: string }> = {
  success: {
    box: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]",
    dot: "bg-[#16A34A]",
  },
  warning: {
    box: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
    dot: "bg-[#D97706]",
  },
  danger: {
    box: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    dot: "bg-[#DC2626]",
  },
  info: {
    box: "bg-[#EEF3FF] text-[#1B439B] border-[#C7D7FE]",
    dot: "bg-[#1B439B]",
  },
  neutral: {
    box: "bg-[#F1F0EC] text-[#525866] border-[#E4E3DD]",
    dot: "bg-[#868C98]",
  },
};

export function inferStatusVariant(status: string): Variant {
  const s = status.toUpperCase();
  if (
    [
      "ACTIVE",
      "VERIFIED",
      "ACCEPTED",
      "CONNECTED",
      "READY",
      "HEALTHY",
      "CONVERTED",
      "COMPLETED",
      "SETTLED",
      "PAID",
      "PUBLISHED",
      "FINALIZED",
      "PRESENT",
      "APPROVED",
      "DELIVERED",
      "LIVE",
      "LIVEKIT_SERVER",
      "CALLED_ON",
      "PASSED",
      "PASS",
      "CLEAN",
      "GRADED",
      "OPEN",
    ].includes(s)
  ) {
    return "success";
  }
  if (
    [
      "PENDING",
      "INVITED",
      "TRIAL",
      "GRACE",
      "PENDING_VERIFICATION",
      "PROVISIONING",
      "PARTIAL",
      "LATE",
      "DRAFT",
      "SCHEDULED",
      "COUNSELLING_SCHEDULED",
      "ADMISSION_PENDING",
      "RETRYING",
      "RAISED",
      "LOCAL_CONTRACT_SIMULATION",
      "QUARANTINED",
      "NOT_SUBMITTED",
      "PENDING_MANUAL_GRADING",
    ].includes(s)
  ) {
    return "warning";
  }
  if (
    [
      "SUSPENDED",
      "REVOKED",
      "DEACTIVATED",
      "REJECTED",
      "FAILED",
      "FAIL",
      "CANCELLED",
      "ABSENT",
      "REVERSED",
      "OVERDUE",
      "WITHDRAWN",
    ].includes(s)
  ) {
    return "danger";
  }
  if (
    [
      "READ_ONLY",
      "PLATFORM",
      "TENANT",
      "STARTED",
      "EXCUSED",
      "NEW",
      "CONTACTED",
      "INTERESTED",
      "PHYSICAL",
      "ONLINE",
      "HYBRID",
      "UPCOMING",
    ].includes(s)
  ) {
    return "info";
  }
  return "neutral";
}

export function StatusBadge({ label, variant }: { label: string; variant?: Variant }) {
  const resolved = variant ?? inferStatusVariant(label);
  const style = STYLES[resolved];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium ${style.box}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      {formatFriendlyStatus(label)}
    </span>
  );
}
