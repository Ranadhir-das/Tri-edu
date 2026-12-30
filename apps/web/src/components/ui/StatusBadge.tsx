"use client";

import React from "react";

type Variant = "success" | "warning" | "danger" | "info" | "neutral";

const STYLES: Record<Variant, string> = {
  success: "bg-[#EFF6FF] text-[#1D4ED8] border-[#C5DDD0]",
  warning: "bg-[#FDF6ED] text-[#9A4D10] border-[#F3D6B5]",
  danger: "bg-[#FDF2F2] text-[#9B2226] border-[#F5C6C7]",
  info: "bg-[#EFF4FA] text-[#1E3A5F] border-[#C5D7EC]",
  neutral: "bg-[#F3F1EA] text-[#44403C] border-[#D1D5DB]",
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
