"use client";

import React from "react";

type Variant = "success" | "warning" | "danger" | "info" | "neutral";

const STYLES: Record<Variant, string> = {
  success: "bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]",
  warning: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  danger: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
  info: "bg-[#EFF6FF] text-[#1E3A8A] border-[#BFDBFE]",
  neutral: "bg-[#F8FAFC] text-[#334155] border-[#CBD5E1]",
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
    ].includes(s)
  ) {
    return "info";
  }
  return "neutral";
}

export function StatusBadge({ label, variant }: { label: string; variant?: Variant }) {
  const resolved = variant ?? inferStatusVariant(label);
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${STYLES[resolved]}`}
    >
      {label.replaceAll("_", " ")}
    </span>
  );
}
