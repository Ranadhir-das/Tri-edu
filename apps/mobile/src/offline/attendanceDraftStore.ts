import { MobileApiClient, MobileApiError, MobileRegisterPayload } from "../api/client";

export interface OfflineAttendanceDraft {
  accountId: string;
  instituteId: string;
  sessionId: string;
  clientOpId: string;
  expectedVersion: number;
  entries: Array<{ enrollment_id: string; status: string }>;
  syncState: "PENDING_SYNC" | "SYNCED" | "CONFLICT";
  conflictMessage?: string;
  updatedAt: string;
}

export interface KeyValueBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class InMemoryDraftBackend implements KeyValueBackend {
  private readonly store = new Map<string, string>();
  async getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  async removeItem(key: string) {
    this.store.delete(key);
  }
}

/**
 * Account- and tenant-scoped local draft queue for Teacher classroom attendance.
 * Strictly supports DRAFT saves with idempotency keys & optimistic version checks;
 * unauthorized offline finalization is prohibited by design.
 */
export class AttendanceDraftStore {
  constructor(private readonly backend: KeyValueBackend = new InMemoryDraftBackend()) {}

  private key(accountId: string, instituteId: string, sessionId: string): string {
    return `edtech_att_draft:${accountId}:${instituteId}:${sessionId}`;
  }

  async saveLocalDraft(params: {
    accountId: string;
    instituteId: string;
    sessionId: string;
    expectedVersion: number;
    entries: Array<{ enrollment_id: string; status: string }>;
    clientOpId?: string;
  }): Promise<OfflineAttendanceDraft> {
    const draft: OfflineAttendanceDraft = {
      accountId: params.accountId,
      instituteId: params.instituteId,
      sessionId: params.sessionId,
      clientOpId: params.clientOpId || `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      expectedVersion: params.expectedVersion,
      entries: params.entries,
      syncState: "PENDING_SYNC",
      updatedAt: new Date().toISOString(),
    };
    await this.backend.setItem(
      this.key(params.accountId, params.instituteId, params.sessionId),
      JSON.stringify(draft),
    );
    return draft;
  }

  async readLocalDraft(
    accountId: string,
    instituteId: string,
    sessionId: string,
  ): Promise<OfflineAttendanceDraft | null> {
    const raw = await this.backend.getItem(this.key(accountId, instituteId, sessionId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as OfflineAttendanceDraft;
      // Defense-in-depth scope check
      if (
        parsed.accountId !== accountId ||
        parsed.instituteId !== instituteId ||
        parsed.sessionId !== sessionId
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async clearDraft(accountId: string, instituteId: string, sessionId: string): Promise<void> {
    await this.backend.removeItem(this.key(accountId, instituteId, sessionId));
  }

  async syncPendingDraft(
    client: MobileApiClient,
    accountId: string,
    instituteId: string,
    sessionId: string,
  ): Promise<{ synced: boolean; conflict: boolean; payload?: MobileRegisterPayload; message?: string }> {
    const draft = await this.readLocalDraft(accountId, instituteId, sessionId);
    if (!draft) return { synced: true, conflict: false };

    try {
      const payload = await client.saveRegisterDraft(sessionId, {
        entries: draft.entries,
        expected_version: draft.expectedVersion,
        client_op_id: draft.clientOpId,
      });
      await this.clearDraft(accountId, instituteId, sessionId);
      return { synced: true, conflict: false, payload };
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 409) {
        const conflicted: OfflineAttendanceDraft = {
          ...draft,
          syncState: "CONFLICT",
          conflictMessage: err.message,
          updatedAt: new Date().toISOString(),
        };
        await this.backend.setItem(
          this.key(accountId, instituteId, sessionId),
          JSON.stringify(conflicted),
        );
        return { synced: false, conflict: true, message: err.message };
      }
      return {
        synced: false,
        conflict: false,
        message: err instanceof Error ? err.message : "Pending sync — offline.",
      };
    }
  }
}

export const sharedAttendanceDraftStore = new AttendanceDraftStore();
