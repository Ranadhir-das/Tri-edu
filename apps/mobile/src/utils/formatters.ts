export function cleanDisplayName(raw: string | null | undefined, fallback = "User"): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^\[DEMO\]\s*/i, "")
    .replace(/\s*\((?:Student|Guardian|Teacher|Owner|Admin)[^)]*\)\s*$/i, "")
    .trim();
  return cleaned || raw.trim() || fallback;
}

export function getFirstName(raw: string | null | undefined, fallback = "there"): string {
  const full = cleanDisplayName(raw, fallback);
  return full.split(/\s+/)[0] || fallback;
}

export function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

export function getInitials(raw: string | null | undefined, fallback = "TE"): string {
  const clean = cleanDisplayName(raw, "");
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const FRIENDLY_LABELS: Record<string, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LATE: "Late",
  EXCUSED: "Excused",
  UNMARKED: "Pending",
  PASSED: "Passed",
  PASS: "Passed",
  FAILED: "Needs work",
  FAIL: "Needs work",
  LIVE: "Live now",
  STARTED: "In progress",
  SCHEDULED: "Scheduled",
  COMPLETED: "Completed",
  ENDED: "Ended",
  CANCELLED: "Cancelled",
  PHYSICAL: "In-person",
  ONLINE: "Online",
  HYBRID: "Hybrid",
  OPEN: "Open now",
  UPCOMING: "Upcoming",
  CLOSED: "Closed",
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  GRADED: "Graded",
  PENDING_MANUAL_GRADING: "Being graded",
  NOT_SUBMITTED: "Due soon",
  OVERDUE: "Overdue",
  PARTIAL: "Partial",
  PAID: "Paid",
  PENDING: "Upcoming",
  SETTLED: "Paid",
  CHAPTER_TEST: "Chapter test",
  UNIT_TEST: "Unit test",
  CLASS_TEST: "Class test",
  PRACTICE_QUIZ: "Practice quiz",
  MOCK_EXAM: "Mock exam",
  FORMAL_ASSESSMENT: "Assessment",
  ACADEMIC: "Academic",
  FINANCE: "Fees",
  GENERAL: "General",
  FATHER: "Father",
  MOTHER: "Mother",
  GUARDIAN: "Guardian",
  MANUAL_UPI_REF: "UPI",
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
};

export function formatFriendlyStatus(raw: string | null | undefined): string {
  if (!raw) return "";
  const key = raw.trim().toUpperCase();
  if (FRIENDLY_LABELS[key]) return FRIENDLY_LABELS[key];
  const words = key.replace(/^MANUAL_/, "").replace(/_REF$/, "").replace(/_/g, " ").toLowerCase();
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

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatFullDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
