import { describe, expect, it, vi } from "vitest";
import { MobileApiClient, MobileOfflineManifestItem } from "../api/client";
import { InMemoryDraftBackend } from "../offline/attendanceDraftStore";
import { computeSha256Hex, ResourceOfflineStore } from "../offline/resourceOfflineStore";
import { CredentialVault, KeyValueSecureStore } from "../security/secureStorage";

function makeFakeVault(token = "test-token"): CredentialVault {
  const map = new Map<string, string>([
    ["edtech_access_token_v1", token],
    ["edtech_refresh_token_v1", "refresh-1"],
  ]);
  const store: KeyValueSecureStore = {
    getItemAsync: async (k) => map.get(k) ?? null,
    setItemAsync: async (k, v) => {
      map.set(k, v);
    },
    deleteItemAsync: async (k) => {
      map.delete(k);
    },
  };
  return new CredentialVault(store);
}

function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(Array.from(text, (ch) => ch.charCodeAt(0)));
}

describe("Gate G Mobile Offline Learning Cache, Checksums, Partitioning & Sync", () => {
  it("verifies SHA-256 checksum, enforces account/tenant isolation, purges expired/revoked items, and wipes on logout & switch", async () => {
    const pdfBytes = asciiBytes("%PDF-1.4\n% Physics Notes\n%%EOF");
    const validSha = await computeSha256Hex(pdfBytes);

    const fetchMock = vi.fn(async () => {
      return new Response(pdfBytes, { status: 200 });
    });

    const client = new MobileApiClient("https://api.example.local/api/v1", makeFakeVault(), undefined, fetchMock);
    const store = new ResourceOfflineStore(new InMemoryDraftBackend());

    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const manifestItem: MobileOfflineManifestItem = {
      entitlement_id: "ent-1",
      resource_id: "res-1",
      title: "Rotational Notes",
      subject_name: "Physics",
      file_asset_id: "file-1",
      filename: "notes.pdf",
      file_size_bytes: pdfBytes.byteLength,
      sha256_checksum: validSha,
      expires_at: futureIso,
      revoked: false,
    };

    // 1. Tampered checksum rejected before storing
    await expect(
      store.downloadAndCacheResource({
        client,
        accountId: "user-A",
        instituteId: "inst-A",
        membershipId: "mem-A1",
        item: { ...manifestItem, sha256_checksum: "0".repeat(64) },
      }),
    ).rejects.toThrow(/Integrity checksum mismatch/);

    // 2. Valid SHA-256 download succeeds
    const rec = await store.downloadAndCacheResource({
      client,
      accountId: "user-A",
      instituteId: "inst-A",
      membershipId: "mem-A1",
      item: manifestItem,
    });
    expect(rec.sha256Checksum).toBe(validSha);

    // 3. Account/Institute/Membership isolation: User B or Inst B sees ZERO cached items!
    expect(await store.listCachedResources("user-B", "inst-A", "mem-A1")).toHaveLength(0);
    expect(await store.listCachedResources("user-A", "inst-B", "mem-B1")).toHaveLength(0);
    expect(await store.listCachedResources("user-A", "inst-A", "mem-A1")).toHaveLength(1);

    // 4. Expired entitlement detected & purged on reconcile
    const farFuture = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const summaryExpired = await store.getStorageSummary("user-A", "inst-A", "mem-A1", farFuture);
    expect(summaryExpired.expiredCount).toBe(1);

    const reconRevoked = await store.reconcileWithManifest("user-A", "inst-A", "mem-A1", [
      { ...manifestItem, revoked: true },
    ]);
    expect(reconRevoked.purgedCount).toBe(1);
    expect(reconRevoked.remainingCount).toBe(0);

    // 5. Re-cache and verify membership-switch wipe & logout wipe!
    await store.downloadAndCacheResource({
      client,
      accountId: "user-A",
      instituteId: "inst-A",
      membershipId: "mem-A1",
      item: manifestItem,
    });
    const switchWiped = await store.wipeAllExceptMembership("user-A", "mem-A2");
    expect(switchWiped).toBe(1);
    expect(await store.listCachedResources("user-A", "inst-A", "mem-A1")).toHaveLength(0);

    await store.downloadAndCacheResource({
      client,
      accountId: "user-A",
      instituteId: "inst-A",
      membershipId: "mem-A2",
      item: manifestItem,
    });
    const logoutWiped = await store.wipeAllForAccount("user-A");
    expect(logoutWiped).toBe(1);
    expect(await store.listCachedResources("user-A", "inst-A", "mem-A2")).toHaveLength(0);
  });

  it("handles idempotent homework sync queue, 409 conflicts, and explicitly prohibits offline exam submission", async () => {
    const store = new ResourceOfflineStore(new InMemoryDraftBackend());

    // Offline exam final submission strictly forbidden
    expect(() => store.assertOfflineExamSubmissionProhibited()).toThrow(
      /Offline high-stakes examination submission is prohibited/,
    );

    await store.enqueueHomeworkSubmission({
      accountId: "user-1",
      instituteId: "inst-1",
      membershipId: "mem-1",
      assignmentId: "hw-1",
      answerText: "Offline draft derivation",
      idempotencyKey: "idem-hw-1",
    });

    // Server returns 409 Conflict -> marked CONFLICT, not silently dropped
    const conflictFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "deadline_passed", message: "Locked" } }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const conflictClient = new MobileApiClient("https://api.example.local/api/v1", makeFakeVault(), undefined, conflictFetch);
    const resConflict = await store.flushHomeworkQueue(conflictClient, "user-1", "inst-1", "mem-1");
    expect(resConflict.conflictCount).toBe(1);
    const pendingAfter = await store.listPendingHomeworkOps("user-1", "inst-1", "mem-1");
    expect(pendingAfter[0].syncState).toBe("CONFLICT");

    // Server returns 200 -> synced cleanly with exact idempotency key
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: { submission: { id: "sub-1", status: "SUBMITTED", current_version_number: 1 } } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const okClient = new MobileApiClient("https://api.example.local/api/v1", makeFakeVault(), undefined, okFetch);
    const resOk = await store.flushHomeworkQueue(okClient, "user-1", "inst-1", "mem-1");
    expect(resOk.syncedCount).toBe(1);
    expect(resOk.remainingCount).toBe(0);
  });
});
