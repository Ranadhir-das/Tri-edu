export function cleanDisplayName(raw: string | null | undefined, fallback = "User"): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^\[DEMO\]\s*/i, "")
    .replace(/\s*\((?:Student|Guardian|Teacher|Owner|Admin|Branch|Accountant|Receptionist)[^)]*\)\s*$/i, "")
    .trim();
  return cleaned || raw.trim() || fallback;
}

const FRIENDLY_STATUS: Record<string, string> = {
  ACTIVE: "Active",
  VERIFIED: "Verified",
  ACCEPTED: "Accepted",
  CONNECTED: "Connected",
  READY: "Ready",
  HEALTHY: "Healthy",
  CONVERTED: "Converted",
  COMPLETED: "Completed",
  SETTLED: "Settled",
  PAID: "Paid",
  PUBLISHED: "Published",
  FINALIZED: "Finalized",
  PRESENT: "Present",
  APPROVED: "Approved",
  DELIVERED: "Delivered",
  LIVE: "Live now",
  LIVEKIT_SERVER: "LiveKit Ready",
  CALLED_ON: "Called on",
  PENDING: "Pending",
  INVITED: "Invited",
  TRIAL: "Trial",
  GRACE: "Grace period",
  PENDING_VERIFICATION: "Pending review",
  PROVISIONING: "Provisioning",
  PARTIAL: "Partial",
  LATE: "Late",
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  COUNSELLING_SCHEDULED: "Counselling",
  ADMISSION_PENDING: "Admission pending",
  RETRYING: "Retrying",
  RAISED: "Hand raised",
  SUSPENDED: "Suspended",
  REVOKED: "Revoked",
  DEACTIVATED: "Deactivated",
  REJECTED: "Rejected",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  ABSENT: "Absent",
  REVERSED: "Reversed",
  OVERDUE: "Overdue",
  WITHDRAWN: "Withdrawn",
  READ_ONLY: "Read only",
  PLATFORM: "Platform",
  TENANT: "Institute",
  STARTED: "In progress",
  EXCUSED: "Excused",
  NEW: "New",
  CONTACTED: "Contacted",
  INTERESTED: "Interested",
  PHYSICAL: "In-person",
  ONLINE: "Online",
  HYBRID: "Hybrid",
  UNMARKED: "Unmarked",
  PASSED: "Passed",
  PASS: "Passed",
  OPEN: "Open",
  CLOSED: "Closed",
  UPCOMING: "Upcoming",
  GRADED: "Graded",
  SUBMITTED: "Submitted",
  NOT_SUBMITTED: "Pending",
  PENDING_MANUAL_GRADING: "Grading",
  MANUAL_UPI_REF: "Manual UPI",
  BANK_TRANSFER: "Bank transfer",
  CASH: "Cash",
  CHEQUE: "Cheque",
  CHAPTER_TEST: "Chapter test",
  UNIT_TEST: "Unit test",
  CLASS_TEST: "Class test",
  PRACTICE_QUIZ: "Practice quiz",
  MOCK_EXAM: "Mock exam",
};

export function formatFriendlyStatus(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const key = trimmed.toUpperCase();
  if (FRIENDLY_STATUS[key]) return FRIENDLY_STATUS[key];
  // If already mixed-case human text (e.g. "Institute Owner"), preserve as-is
  if (trimmed !== trimmed.toUpperCase() && !trimmed.includes("_")) {
    return trimmed;
  }
  const words = key.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatMoney(amount: string | number | null | undefined, currency = "INR"): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return `${currency} 0`;
  const sym = currency === "INR" ? "₹" : `${currency} `;
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return `${sym}${num.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}
