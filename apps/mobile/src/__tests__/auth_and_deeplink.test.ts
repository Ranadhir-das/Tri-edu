import { describe, expect, it, vi } from "vitest";
import { CredentialVault, KeyValueSecureStore } from "../security/secureStorage";
import {
  buildRoutePathFromSegments,
  evaluateDeepLink,
  MOBILE_TABS_BY_ROLE,
  resolveMobileMode,
} from "../security/deepLinkGuard";
import { MobileApiClient, MobileApiError } from "../api/client";

function createMemorySecureStore(): KeyValueSecureStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    async getItemAsync(k) {
      return map.get(k) ?? null;
    },
    async setItemAsync(k, v) {
      map.set(k, v);
    },
    async deleteItemAsync(k) {
      map.delete(k);
    },
  };
}

describe("Mobile SecureStore Credential Vault", () => {
  it("stores, reads, and completely clears credentials on logout/revocation", async () => {
    const backing = createMemorySecureStore();
    const vault = new CredentialVault(backing);

    await vault.save({ accessToken: "acc_1", refreshToken: "ref_1" });
    expect(await vault.read()).toEqual({ accessToken: "acc_1", refreshToken: "ref_1" });

    await vault.clearAll();
    expect(await vault.read()).toBeNull();
    expect(backing.map.size).toBe(0);
  });
});

describe("Mobile Deep-Link Authorization Guard", () => {
  it("rejects unauthenticated deep links to protected role routes", () => {
    const res = evaluateDeepLink("/(teacher)/today", { isAuthenticated: false, activeMode: null });
    expect(res.allowed).toBe(false);
    expect(res.targetGroup).toBe("AUTH");
  });

  it("rejects cross-role deep links (Student -> Teacher, Teacher -> Guardian)", () => {
    expect(
      evaluateDeepLink("/(teacher)/students", { isAuthenticated: true, activeMode: "STUDENT" }).allowed,
    ).toBe(false);
    expect(
      evaluateDeepLink("/(guardian)/fees", { isAuthenticated: true, activeMode: "TEACHER" }).allowed,
    ).toBe(false);
  });

  it("strictly blocks Guardians from opening student exam or live-student routes", () => {
    const res = evaluateDeepLink("/(guardian)/exam/123", { isAuthenticated: true, activeMode: "GUARDIAN" });
    expect(res.allowed).toBe(false);
  });

  it("allows matching authorized role deep links and exposes exact Section 5.5 tabs", () => {
    expect(
      evaluateDeepLink("/(student)/results", { isAuthenticated: true, activeMode: "STUDENT" }).allowed,
    ).toBe(true);
    expect(MOBILE_TABS_BY_ROLE.TEACHER).toEqual(["Today", "Classes", "Tasks", "Students", "More"]);
    expect(MOBILE_TABS_BY_ROLE.STUDENT).toEqual(["Today", "Classes", "Learn", "Results", "More"]);
    expect(MOBILE_TABS_BY_ROLE.GUARDIAN).toEqual(["Home", "Attendance", "Progress", "Fees", "More"]);
    expect(resolveMobileMode("INSTITUTE_OWNER")).toBeNull();
  });

  it("preserves Expo Router route groups from useSegments so Student/Teacher/Guardian tabs do not bounce back to select-membership", () => {
    const studentPath = buildRoutePathFromSegments(["(student)", "today"], "/today");
    expect(studentPath).toBe("/(student)/today");
    expect(evaluateDeepLink(studentPath, { isAuthenticated: true, activeMode: "STUDENT" }).allowed).toBe(true);
    expect(evaluateDeepLink(studentPath, { isAuthenticated: true, activeMode: "TEACHER" }).allowed).toBe(false);
    expect(evaluateDeepLink(studentPath, { isAuthenticated: true, activeMode: "GUARDIAN" }).allowed).toBe(false);

    const teacherPath = buildRoutePathFromSegments(["(teacher)", "today"], "/today");
    expect(evaluateDeepLink(teacherPath, { isAuthenticated: true, activeMode: "TEACHER" }).allowed).toBe(true);
    expect(evaluateDeepLink(teacherPath, { isAuthenticated: true, activeMode: "STUDENT" }).allowed).toBe(false);

    const guardianPath = buildRoutePathFromSegments(["(guardian)", "home"], "/home");
    expect(evaluateDeepLink(guardianPath, { isAuthenticated: true, activeMode: "GUARDIAN" }).allowed).toBe(true);
    expect(
      evaluateDeepLink("trieduparent://(guardian)/notices", { isAuthenticated: true, activeMode: "GUARDIAN" }).allowed,
    ).toBe(true);
    expect(
      evaluateDeepLink("trieduparent://(guardian)/exam/123", { isAuthenticated: true, activeMode: "GUARDIAN" }).allowed,
    ).toBe(false);
  });
});

describe("MobileApiClient Token Rotation, Expiry & Network Error Handling", () => {
  it("clears SecureStore and invokes onSessionExpired when refresh fails after 401", async () => {
    const backing = createMemorySecureStore();
    const vault = new CredentialVault(backing);
    await vault.save({ accessToken: "expired_acc", refreshToken: "revoked_ref" });

    const onExpired = vi.fn();
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "session_revoked", message: "Revoked" } }), {
        status: 401,
      }),
    );

    const api = new MobileApiClient("http://127.0.0.1:8000/api/v1", vault, onExpired, mockFetch);
    await expect(api.getMe()).rejects.toBeInstanceOf(MobileApiError);
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(await vault.read()).toBeNull();
  });

  it("surfaces clean network_error on connectivity failure", async () => {
    const vault = new CredentialVault(createMemorySecureStore());
    const mockFetch = vi.fn().mockRejectedValue(new TypeError("Network failed"));
    const api = new MobileApiClient("http://127.0.0.1:8000/api/v1", vault, undefined, mockFetch);

    await expect(api.login("a@b.com", "password1234")).rejects.toMatchObject({
      code: "network_error",
      status: 0,
    });
  });
});
