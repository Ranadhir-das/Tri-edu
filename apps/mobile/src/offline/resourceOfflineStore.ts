import { MobileApiClient, MobileApiError, MobileOfflineManifestItem } from "../api/client";
import { InMemoryDraftBackend, KeyValueBackend } from "./attendanceDraftStore";

export interface CachedResourceRecord {
  accountId: string;
  instituteId: string;
  membershipId: string;
  resourceId: string;
  fileAssetId: string;
  filename: string;
  title: string;
  subjectName: string;
  sha256Checksum: string;
  sizeBytes: number;
  expiresAt: string | null;
  downloadedAt: string;
  payloadBase64: string;
}

export interface PendingHomeworkOp {
  id: string;
  accountId: string;
  instituteId: string;
  membershipId: string;
  assignmentId: string;
  answerText: string;
  idempotencyKey: string;
  syncState: "PENDING_SYNC" | "CONFLICT" | "FAILED";
  errorMessage?: string;
  updatedAt: string;
}

export interface OfflineStorageSummary {
  fileCount: number;
  totalBytes: number;
  expiredCount: number;
}

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const trip = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(trip >> 18) & 63];
    out += B64_ALPHABET[(trip >> 12) & 63];
    out += has1 ? B64_ALPHABET[(trip >> 6) & 63] : "=";
    out += has2 ? B64_ALPHABET[trip & 63] : "=";
  }
  return out;
}

interface SubtleCryptoLike {
  digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256PureJsHex(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

/**
 * Deterministic SHA-256 hex digest using WebCrypto when available,
 * with a pure TypeScript RFC-6234 fallback for React Native Hermes runtimes.
 */
export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const g = globalThis as unknown as { crypto?: { subtle?: SubtleCryptoLike } };
  if (g.crypto?.subtle) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await g.crypto.subtle.digest("SHA-256", copy);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return sha256PureJsHex(bytes);
}

/**
 * Account-, Institute-, and Membership-partitioned offline learning resource cache & sync store.
 *
 * Security guarantees:
 * 1. Strictly partitioned by (accountId, instituteId, membershipId) — zero cross-account/tenant leakage.
 * 2. Every downloaded file is SHA-256 verified against the server manifest before storing.
 * 3. Entitlement expiration & server revocations automatically purge local cached bytes on sync.
 * 4. Logout, session revocation, or membership switching wipes unauthorized cached content immediately.
 * 5. Offline high-stakes examination completion is explicitly prohibited (server-clock authoritative).
 */
export class ResourceOfflineStore {
  private readonly indexKey = "edtech_offline_partition_index_v1";

  constructor(private readonly backend: KeyValueBackend = new InMemoryDraftBackend()) {}

  private partitionKey(accountId: string, instituteId: string, membershipId: string): string {
    return `edtech_res_cache:${accountId}:${instituteId}:${membershipId}`;
  }

  private hwQueueKey(accountId: string, instituteId: string, membershipId: string): string {
    return `edtech_hw_queue:${accountId}:${instituteId}:${membershipId}`;
  }

  private async registerPartition(key: string): Promise<void> {
    const raw = await this.backend.getItem(this.indexKey);
    const keys: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (!keys.includes(key)) {
      keys.push(key);
      await this.backend.setItem(this.indexKey, JSON.stringify(keys));
    }
  }

  async listCachedResources(
    accountId: string,
    instituteId: string,
    membershipId: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<Array<CachedResourceRecord & { isExpired: boolean }>> {
    const raw = await this.backend.getItem(this.partitionKey(accountId, instituteId, membershipId));
    if (!raw) return [];
    const items = JSON.parse(raw) as CachedResourceRecord[];
    const nowMs = Date.parse(nowIso);
    return items
      .filter(
        (it) =>
          it.accountId === accountId &&
          it.instituteId === instituteId &&
          it.membershipId === membershipId,
      )
      .map((it) => ({
        ...it,
        isExpired: it.expiresAt !== null && Date.parse(it.expiresAt) <= nowMs,
      }));
  }

  async downloadAndCacheResource(params: {
    client: MobileApiClient;
    accountId: string;
    instituteId: string;
    membershipId: string;
    item: MobileOfflineManifestItem;
  }): Promise<CachedResourceRecord> {
    if (params.item.revoked) {
      throw new Error("Offline entitlement has been revoked by the institute.");
    }
    if (params.item.expires_at && Date.parse(params.item.expires_at) <= Date.now()) {
      throw new Error("Offline entitlement has expired.");
    }

    const bytes = await params.client.downloadPrivateFileBytes(params.item.file_asset_id);
    const actualSha = await computeSha256Hex(bytes);
    if (actualSha.toLowerCase() !== params.item.sha256_checksum.toLowerCase()) {
      throw new Error(
        `Integrity checksum mismatch for '${params.item.filename}'. Corrupted download discarded.`,
      );
    }

    const record: CachedResourceRecord = {
      accountId: params.accountId,
      instituteId: params.instituteId,
      membershipId: params.membershipId,
      resourceId: params.item.resource_id,
      fileAssetId: params.item.file_asset_id,
      filename: params.item.filename,
      title: params.item.title,
      subjectName: params.item.subject_name,
      sha256Checksum: actualSha,
      sizeBytes: bytes.byteLength,
      expiresAt: params.item.expires_at,
      downloadedAt: new Date().toISOString(),
      payloadBase64: bytesToBase64(bytes),
    };

    const pKey = this.partitionKey(params.accountId, params.instituteId, params.membershipId);
    const existing = await this.listCachedResources(
      params.accountId,
      params.instituteId,
      params.membershipId,
    );
    const next = existing
      .filter((r) => r.resourceId !== record.resourceId)
      .map(({ isExpired: _ignored, ...rest }) => rest);
    next.push(record);
    await this.backend.setItem(pKey, JSON.stringify(next));
    await this.registerPartition(pKey);
    return record;
  }

  async removeCachedResource(
    accountId: string,
    instituteId: string,
    membershipId: string,
    resourceId: string,
  ): Promise<void> {
    const pKey = this.partitionKey(accountId, instituteId, membershipId);
    const existing = await this.listCachedResources(accountId, instituteId, membershipId);
    const next = existing
      .filter((r) => r.resourceId !== resourceId)
      .map(({ isExpired: _ignored, ...rest }) => rest);
    await this.backend.setItem(pKey, JSON.stringify(next));
  }

  /**
   * Reconciles local offline downloads against fresh server manifest:
   * purges any resource that was archived, revoked, removed from student's enrollment, or expired.
   */
  async reconcileWithManifest(
    accountId: string,
    instituteId: string,
    membershipId: string,
    manifest: MobileOfflineManifestItem[],
    nowIso: string = new Date().toISOString(),
  ): Promise<{ purgedCount: number; remainingCount: number }> {
    const pKey = this.partitionKey(accountId, instituteId, membershipId);
    const existing = await this.listCachedResources(accountId, instituteId, membershipId, nowIso);
    const allowedById = new Map(
      manifest.filter((m) => !m.revoked).map((m) => [m.resource_id, m]),
    );
    const nowMs = Date.parse(nowIso);
    const kept: CachedResourceRecord[] = [];

    for (const item of existing) {
      const m = allowedById.get(item.resourceId);
      const expired =
        (m?.expires_at && Date.parse(m.expires_at) <= nowMs) ||
        (item.expiresAt !== null && Date.parse(item.expiresAt) <= nowMs);
      if (!m || expired || m.sha256_checksum.toLowerCase() !== item.sha256Checksum.toLowerCase()) {
        continue;
      }
      const { isExpired: _ignored, ...clean } = item;
      kept.push({ ...clean, expiresAt: m.expires_at });
    }

    await this.backend.setItem(pKey, JSON.stringify(kept));
    return { purgedCount: existing.length - kept.length, remainingCount: kept.length };
  }

  async getStorageSummary(
    accountId: string,
    instituteId: string,
    membershipId: string,
    nowIso?: string,
  ): Promise<OfflineStorageSummary> {
    const items = await this.listCachedResources(accountId, instituteId, membershipId, nowIso);
    return {
      fileCount: items.length,
      totalBytes: items.reduce((acc, r) => acc + r.sizeBytes, 0),
      expiredCount: items.filter((r) => r.isExpired).length,
    };
  }

  // ---- Idempotent Pending Homework Sync Queue ----

  async enqueueHomeworkSubmission(params: {
    accountId: string;
    instituteId: string;
    membershipId: string;
    assignmentId: string;
    answerText: string;
    idempotencyKey?: string;
  }): Promise<PendingHomeworkOp> {
    const qKey = this.hwQueueKey(params.accountId, params.instituteId, params.membershipId);
    const raw = await this.backend.getItem(qKey);
    const ops: PendingHomeworkOp[] = raw ? (JSON.parse(raw) as PendingHomeworkOp[]) : [];
    const op: PendingHomeworkOp = {
      id: `hwop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      accountId: params.accountId,
      instituteId: params.instituteId,
      membershipId: params.membershipId,
      assignmentId: params.assignmentId,
      answerText: params.answerText,
      idempotencyKey:
        params.idempotencyKey || `mob-hw-${params.assignmentId}-${Date.now()}`,
      syncState: "PENDING_SYNC",
      updatedAt: new Date().toISOString(),
    };
    ops.push(op);
    await this.backend.setItem(qKey, JSON.stringify(ops));
    await this.registerPartition(qKey);
    return op;
  }

  async listPendingHomeworkOps(
    accountId: string,
    instituteId: string,
    membershipId: string,
  ): Promise<PendingHomeworkOp[]> {
    const raw = await this.backend.getItem(this.hwQueueKey(accountId, instituteId, membershipId));
    return raw ? (JSON.parse(raw) as PendingHomeworkOp[]) : [];
  }

  async flushHomeworkQueue(
    client: MobileApiClient,
    accountId: string,
    instituteId: string,
    membershipId: string,
  ): Promise<{ syncedCount: number; conflictCount: number; remainingCount: number }> {
    const qKey = this.hwQueueKey(accountId, instituteId, membershipId);
    const ops = await this.listPendingHomeworkOps(accountId, instituteId, membershipId);
    let syncedCount = 0;
    let conflictCount = 0;
    const remaining: PendingHomeworkOp[] = [];

    for (const op of ops) {
      try {
        await client.submitAssignment(op.assignmentId, {
          answer_text: op.answerText,
          idempotency_key: op.idempotencyKey,
        });
        syncedCount += 1;
      } catch (err) {
        if (err instanceof MobileApiError && (err.status === 409 || err.status === 403)) {
          conflictCount += 1;
          remaining.push({
            ...op,
            syncState: "CONFLICT",
            errorMessage: err.message,
            updatedAt: new Date().toISOString(),
          });
        } else {
          remaining.push({
            ...op,
            syncState: "PENDING_SYNC",
            errorMessage: err instanceof Error ? err.message : "Offline — will retry.",
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    await this.backend.setItem(qKey, JSON.stringify(remaining));
    return { syncedCount, conflictCount, remainingCount: remaining.length };
  }

  /**
   * Explicitly forbids queuing offline final submission for high-stakes timed examinations.
   */
  assertOfflineExamSubmissionProhibited(): never {
    throw new Error(
      "Offline high-stakes examination submission is prohibited. Server clock and live deadline validation are mandatory.",
    );
  }

  // ---- Mandatory Wipes on Logout, Session Revocation & Membership Switch ----

  async wipeAllForAccount(accountId: string): Promise<number> {
    const raw = await this.backend.getItem(this.indexKey);
    if (!raw) return 0;
    const keys = JSON.parse(raw) as string[];
    let wiped = 0;
    const kept: string[] = [];
    for (const k of keys) {
      if (k.includes(`:${accountId}:`)) {
        await this.backend.removeItem(k);
        wiped += 1;
      } else {
        kept.push(k);
      }
    }
    await this.backend.setItem(this.indexKey, JSON.stringify(kept));
    return wiped;
  }

  async wipeAllExceptMembership(accountId: string, activeMembershipId: string): Promise<number> {
    const raw = await this.backend.getItem(this.indexKey);
    if (!raw) return 0;
    const keys = JSON.parse(raw) as string[];
    let wiped = 0;
    const kept: string[] = [];
    for (const k of keys) {
      if (k.includes(`:${accountId}:`) && !k.endsWith(`:${activeMembershipId}`)) {
        await this.backend.removeItem(k);
        wiped += 1;
      } else {
        kept.push(k);
      }
    }
    await this.backend.setItem(this.indexKey, JSON.stringify(kept));
    return wiped;
  }
}

export const sharedResourceOfflineStore = new ResourceOfflineStore();
