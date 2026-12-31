export type MobileRoleMode = "TEACHER" | "STUDENT" | "GUARDIAN";

export interface DeepLinkDecision {
  allowed: boolean;
  targetGroup: MobileRoleMode | "AUTH" | null;
  reason?: string;
}

const ROLE_ROUTE_PREFIXES: Record<MobileRoleMode, string[]> = {
  TEACHER: ["/(teacher)", "/teacher"],
  STUDENT: ["/(student)", "/student"],
  GUARDIAN: ["/(guardian)", "/guardian"],
};

export function buildRoutePathFromSegments(segments: readonly string[], fallbackPathname: string): string {
  if (segments.length > 0) {
    return `/${segments.join("/")}`;
  }
  return fallbackPathname || "/";
}

export function resolveMobileMode(roleCategory: string | null | undefined): MobileRoleMode | null {
  if (!roleCategory) return null;
  if (roleCategory === "TEACHER" || roleCategory === "TEACHING_ASSISTANT") return "TEACHER";
  if (roleCategory === "STUDENT") return "STUDENT";
  if (roleCategory === "GUARDIAN") return "GUARDIAN";
  return null;
}

/**
 * Enforces authorized deep-link routing on mobile.
 * Rejects unauthenticated deep links, cross-role deep links (e.g. Guardian opening a Student exam route),
 * and unknown paths.
 */
export function evaluateDeepLink(
  rawPath: string,
  authState: { isAuthenticated: boolean; activeMode: MobileRoleMode | null },
): DeepLinkDecision {
  const normalized = rawPath.trim().replace(/^(?:trieduparent|triedu|edtechplatform):\/\//i, "/");
  if (!normalized.startsWith("/")) {
    return { allowed: false, targetGroup: null, reason: "Malformed deep-link path." };
  }

  if (normalized.startsWith("/(auth)") || normalized === "/login" || normalized === "/select-membership") {
    return { allowed: true, targetGroup: "AUTH" };
  }

  if (!authState.isAuthenticated || !authState.activeMode) {
    return {
      allowed: false,
      targetGroup: "AUTH",
      reason: "Authentication and verified membership selection are required before opening this link.",
    };
  }

  // Hard guard: Guardians can never open Student exam or live classroom participation routes
  if (authState.activeMode === "GUARDIAN" && /\/(exam|attempt|live-student|live-class)/i.test(normalized)) {
    return {
      allowed: false,
      targetGroup: null,
      reason: "Guardians cannot access student exam or live classroom participation routes.",
    };
  }

  const allowedPrefixes = ROLE_ROUTE_PREFIXES[authState.activeMode];
  const matchesCurrentRole = allowedPrefixes.some((prefix) => normalized.startsWith(prefix));
  if (!matchesCurrentRole) {
    return {
      allowed: false,
      targetGroup: null,
      reason: `Deep link "${normalized}" is not authorized for active mobile role ${authState.activeMode}.`,
    };
  }

  return { allowed: true, targetGroup: authState.activeMode };
}

export const MOBILE_TABS_BY_ROLE: Record<MobileRoleMode, readonly string[]> = {
  TEACHER: ["Today", "Classes", "Tasks", "Students", "More"],
  STUDENT: ["Today", "Classes", "Learn", "Results", "More"],
  GUARDIAN: ["Home", "Attendance", "Progress", "Fees", "More"],
};
