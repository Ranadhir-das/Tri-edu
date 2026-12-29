import { describe, expect, it, vi } from "vitest";
import { MobileApiClient } from "../api/client";
import { AttendanceDraftStore, InMemoryDraftBackend } from "../offline/attendanceDraftStore";
import { CredentialVault } from "../security/secureStorage";

function createMemoryVault(): CredentialVault {
  const map = new Map<string, string>();
  return new CredentialVault({
    getItemAsync: async (k) => map.get(k) ?? null,
    setItemAsync: async (k, v) => {
      map.set(k, v);
    },
    deleteItemAsync: async (k) => {
      map.delete(k);
    },
  });
}

describe("Gate F Mobile ERP & Offline Attendance Draft Store", () => {
  it("isolates offline attendance drafts strictly by accountId and instituteId", async () => {
    const store = new AttendanceDraftStore(new InMemoryDraftBackend());
    await store.saveLocalDraft({
      accountId: "teacher-1",
      instituteId: "inst-a",
      sessionId: "sess-1",
      expectedVersion: 1,
      entries: [{ enrollment_id: "enr-1", status: "PRESENT" }],
    });

    const own = await store.readLocalDraft("teacher-1", "inst-a", "sess-1");
    expect(own?.syncState).toBe("PENDING_SYNC");
    expect(own?.entries[0]?.status).toBe("PRESENT");

    // Different institute or different user cannot read the draft
    expect(await store.readLocalDraft("teacher-1", "inst-b", "sess-1")).toBeNull();
    expect(await store.readLocalDraft("teacher-2", "inst-a", "sess-1")).toBeNull();
  });

  it("surfaces HTTP 409 optimistic version conflicts without silently overwriting server state", async () => {
    const vault = createMemoryVault();
    await vault.save({ accessToken: "tok", refreshToken: "ref" });

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "version_conflict",
            message: "Register modified concurrently (expected v1, actual v2).",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = new MobileApiClient("http://localhost:8000/api/v1", vault, undefined, mockFetch as unknown as typeof fetch);
    const store = new AttendanceDraftStore(new InMemoryDraftBackend());

    await store.saveLocalDraft({
      accountId: "teacher-1",
      instituteId: "inst-a",
      sessionId: "sess-1",
      expectedVersion: 1,
      entries: [{ enrollment_id: "enr-1", status: "PRESENT" }],
    });

    const result = await store.syncPendingDraft(client, "teacher-1", "inst-a", "sess-1");
    expect(result.synced).toBe(false);
    expect(result.conflict).toBe(true);

    const updated = await store.readLocalDraft("teacher-1", "inst-a", "sess-1");
    expect(updated?.syncState).toBe("CONFLICT");
    expect(updated?.conflictMessage).toContain("concurrently");
  });

  it("routes verified guardian ward attendance and fee calls to ward-scoped endpoints", async () => {
    const vault = createMemoryVault();
    await vault.save({ accessToken: "g-tok", refreshToken: "g-ref" });

    const calledUrls: string[] = [];
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      calledUrls.push(url);
      return new Response(JSON.stringify({ data: { summary: null, records: [], agreements: [], payments: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = new MobileApiClient("http://localhost:8000/api/v1", vault, undefined, mockFetch as unknown as typeof fetch);
    await client.getWardAttendance("ward-mem-1");
    await client.getWardFees("ward-mem-1");
    await client.getSessions("ward-mem-1");

    expect(calledUrls).toEqual([
      "http://localhost:8000/api/v1/institutes/current/attendance/wards/ward-mem-1",
      "http://localhost:8000/api/v1/institutes/current/finance/wards/ward-mem-1",
      "http://localhost:8000/api/v1/institutes/current/academics/sessions?ward_student_membership_id=ward-mem-1",
    ]);
  });
});
