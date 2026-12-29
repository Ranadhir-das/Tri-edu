import { CredentialVault } from "../security/secureStorage";

export interface MobileMembership {
  id: string;
  institute_id: string;
  institute_name: string;
  institute_status: string;
  role_code: string;
  role_name: string;
  role_category: string;
  all_branches_access: boolean;
  branch_ids: string[];
  status: string;
  permissions: string[];
}

export interface MobileMePayload {
  user: {
    id: string;
    email: string;
    full_name: string;
    mfa_enabled: boolean;
  };
  session_id: string;
  mfa_verified: boolean;
  active_membership: MobileMembership | null;
  memberships: MobileMembership[];
}

export class MobileApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "MobileApiError";
  }
}

export class MobileApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly vault: CredentialVault,
    private readonly onSessionExpired?: () => void,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(
    path: string,
    options: { method?: string; body?: unknown; auth?: boolean; retryOn401?: boolean } = {},
  ): Promise<T> {
    const auth = options.auth ?? true;
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (auth) {
      const creds = await this.vault.read();
      if (creds?.accessToken) {
        headers.Authorization = `Bearer ${creds.accessToken}`;
      }
    }

    let resp: Response;
    try {
      resp = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new MobileApiError(
        "Network unavailable. Check your connection and retry.",
        "network_error",
        0,
      );
    }

    const parsed = (await resp.json().catch(() => ({}))) as Record<string, unknown>;

    if (resp.status === 401 && auth && options.retryOn401 !== false) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        return this.request<T>(path, { ...options, retryOn401: false });
      }
      await this.vault.clearAll();
      this.onSessionExpired?.();
    }

    if (!resp.ok) {
      const err = (parsed.error as { code?: string; message?: string }) || {};
      throw new MobileApiError(
        err.message || `Request failed (${resp.status})`,
        err.code || "api_error",
        resp.status,
      );
    }

    return parsed as T;
  }

  private async tryRefresh(): Promise<boolean> {
    const creds = await this.vault.read();
    if (!creds?.refreshToken) return false;
    try {
      const resp = await this.fetchImpl(`${this.baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refresh_token: creds.refreshToken }),
      });
      if (!resp.ok) return false;
      const body = (await resp.json()) as {
        data?: { access_token?: string; refresh_token?: string };
      };
      if (!body.data?.access_token || !body.data?.refresh_token) return false;
      await this.vault.save({
        accessToken: body.data.access_token,
        refreshToken: body.data.refresh_token,
      });
      return true;
    } catch {
      return false;
    }
  }

  async login(email: string, password: string, clientType: "MOBILE_ANDROID" | "MOBILE_IOS" = "MOBILE_ANDROID") {
    const res = await this.request<{
      data: MobileMePayload & { access_token: string; refresh_token: string; mfa_required: boolean };
    }>("/auth/mobile/login", {
      method: "POST",
      auth: false,
      body: { email, password, client_type: clientType, device_name: clientType },
    });
    await this.vault.save({
      accessToken: res.data.access_token,
      refreshToken: res.data.refresh_token,
    });
    return res.data;
  }

  async getMe(): Promise<MobileMePayload> {
    const res = await this.request<{ data: MobileMePayload }>("/me/");
    return res.data;
  }

  async selectMembership(membershipId: string): Promise<MobileMePayload> {
    const res = await this.request<{ data: MobileMePayload & { access_token?: string } }>(
      "/auth/select-membership",
      { method: "POST", body: { membership_id: membershipId } },
    );
    const existing = await this.vault.read();
    if (res.data.access_token && existing?.refreshToken) {
      await this.vault.save({
        accessToken: res.data.access_token,
        refreshToken: existing.refreshToken,
      });
    }
    return res.data;
  }

  async getVerifiedWards(): Promise<
    Array<{ id: string; student_membership_id: string; student_name: string; relationship_type: string }>
  > {
    const res = await this.request<{
      data: Array<{ id: string; student_membership_id: string; student_name: string; relationship_type: string }>;
    }>("/institutes/current/guardian-links/my-wards");
    return res.data;
  }

  async logout(): Promise<void> {
    try {
      await this.request("/auth/logout", { method: "POST", retryOn401: false });
    } finally {
      await this.vault.clearAll();
    }
  }
}
