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

export interface MobileSessionRow {
  id: string;
  branch: string;
  branch_code: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  subject_name: string;
  teacher_name: string;
  classroom_name: string | null;
  teaching_mode: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  status: string;
}

export interface MobileBatchRow {
  id: string;
  code: string;
  name: string;
  course_name: string;
  capacity: number;
  active_enrollment_count: number;
}

export interface MobileRegisterRecord {
  id: string;
  enrollment: string;
  student_name: string;
  admission_number: string;
  status: "UNMARKED" | "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
  qr_checked_in: boolean;
}

export interface MobileRegisterPayload {
  register: {
    id: string;
    session: string;
    status: "DRAFT" | "FINALIZED";
    version: number;
  };
  records: MobileRegisterRecord[];
  summary: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    unmarked: number;
    attendance_percentage: number | null;
  };
}

export interface MobileAttendanceHistory {
  summary: {
    present: number;
    late: number;
    absent: number;
    excused: number;
    unmarked: number;
    attendance_percentage: number | null;
  };
  records: Array<{
    id: string;
    session_start_at: string;
    batch_name: string;
    subject_name: string;
    status: string;
    qr_checked_in: boolean;
  }>;
}

export interface MobileFeeLedgerPayload {
  summary: {
    currency: string;
    total_payable: string;
    total_paid: string;
    outstanding_balance: string;
    agreement_count: number;
  } | null;
  agreements: Array<{
    id: string;
    agreement_number: string;
    plan_name_snapshot: string;
    net_payable_amount: string;
    paid_amount: string;
    outstanding_balance: string;
    status: string;
  }>;
  payments: Array<{
    id: string;
    amount: string;
    currency: string;
    payment_date: string;
    payment_method: string;
    status: string;
    receipt_id: string | null;
    receipt_number: string | null;
  }>;
}

export interface MobileInboxPayload {
  unread_count: number;
  notifications: Array<{
    id: string;
    category: string;
    title: string;
    body: string;
    is_read: boolean;
    created_at: string;
  }>;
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
    const res = await this.request<{ data: MobileMePayload }>("/me");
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

  // ---- Gate F Connected ERP Endpoints ----

  async getSessions(wardStudentMembershipId?: string): Promise<MobileSessionRow[]> {
    const q = wardStudentMembershipId
      ? `?ward_student_membership_id=${encodeURIComponent(wardStudentMembershipId)}`
      : "";
    const res = await this.request<{ data: MobileSessionRow[] }>(
      `/institutes/current/academics/sessions${q}`,
    );
    return res.data;
  }

  async getBatches(): Promise<MobileBatchRow[]> {
    const res = await this.request<{ data: MobileBatchRow[] }>("/institutes/current/academics/batches");
    return res.data;
  }

  async getBatchRoster(batchId: string): Promise<{
    batch: MobileBatchRow;
    enrollments: Array<{ id: string; student_name: string; admission_number: string; status: string }>;
  }> {
    const res = await this.request<{
      data: {
        batch: MobileBatchRow;
        enrollments: Array<{ id: string; student_name: string; admission_number: string; status: string }>;
      };
    }>(`/institutes/current/academics/batches/${batchId}/roster`);
    return res.data;
  }

  async startSession(sessionId: string): Promise<MobileSessionRow> {
    const res = await this.request<{ data: MobileSessionRow }>(
      `/institutes/current/academics/sessions/${sessionId}/start`,
      { method: "POST", body: {} },
    );
    return res.data;
  }

  async completeSession(sessionId: string): Promise<MobileSessionRow> {
    const res = await this.request<{ data: MobileSessionRow }>(
      `/institutes/current/academics/sessions/${sessionId}/complete`,
      { method: "POST", body: {} },
    );
    return res.data;
  }

  async getStaffAttendance(): Promise<
    Array<{ id: string; work_date: string; check_in_at: string; check_out_at: string | null; status: string }>
  > {
    const res = await this.request<{
      data: Array<{ id: string; work_date: string; check_in_at: string; check_out_at: string | null; status: string }>;
    }>("/institutes/current/attendance/staff");
    return res.data;
  }

  async staffCheckIn(branchId: string, notes = ""): Promise<{ id: string; status: string }> {
    const res = await this.request<{ data: { id: string; status: string } }>(
      "/institutes/current/attendance/staff/check-in",
      { method: "POST", body: { branch_id: branchId, notes } },
    );
    return res.data;
  }

  async staffCheckOut(workAttendanceId: string): Promise<{ id: string; check_out_at: string | null }> {
    const res = await this.request<{ data: { id: string; check_out_at: string | null } }>(
      `/institutes/current/attendance/staff/${workAttendanceId}/check-out`,
      { method: "POST", body: {} },
    );
    return res.data;
  }

  async getSessionRegister(sessionId: string): Promise<MobileRegisterPayload> {
    const res = await this.request<{ data: MobileRegisterPayload }>(
      `/institutes/current/attendance/sessions/${sessionId}/register`,
    );
    return res.data;
  }

  async saveRegisterDraft(
    sessionId: string,
    payload: {
      entries: Array<{ enrollment_id: string; status: string }>;
      expected_version?: number;
      client_op_id: string;
    },
  ): Promise<MobileRegisterPayload> {
    const res = await this.request<{ data: MobileRegisterPayload }>(
      `/institutes/current/attendance/sessions/${sessionId}/register`,
      { method: "PUT", body: payload },
    );
    return res.data;
  }

  async finalizeRegister(sessionId: string): Promise<MobileRegisterPayload> {
    const res = await this.request<{ data: MobileRegisterPayload }>(
      `/institutes/current/attendance/sessions/${sessionId}/register/finalize`,
      { method: "POST" },
    );
    return res.data;
  }

  async submitQrCheckIn(token: string): Promise<{ id: string; checked_in_at: string }> {
    const res = await this.request<{ data: { id: string; checked_in_at: string } }>(
      "/institutes/current/attendance/qr-checkin",
      { method: "POST", body: { token } },
    );
    return res.data;
  }

  async getMyAttendance(): Promise<MobileAttendanceHistory> {
    const res = await this.request<{ data: MobileAttendanceHistory }>("/institutes/current/attendance/my");
    return res.data;
  }

  async getWardAttendance(studentMembershipId: string): Promise<MobileAttendanceHistory> {
    const res = await this.request<{ data: MobileAttendanceHistory }>(
      `/institutes/current/attendance/wards/${studentMembershipId}`,
    );
    return res.data;
  }

  async getMyFees(): Promise<MobileFeeLedgerPayload> {
    const res = await this.request<{ data: MobileFeeLedgerPayload }>("/institutes/current/finance/my");
    return res.data;
  }

  async getWardFees(studentMembershipId: string): Promise<MobileFeeLedgerPayload> {
    const res = await this.request<{ data: MobileFeeLedgerPayload }>(
      `/institutes/current/finance/wards/${studentMembershipId}`,
    );
    return res.data;
  }

  async getInbox(): Promise<MobileInboxPayload> {
    const res = await this.request<{ data: MobileInboxPayload }>("/institutes/current/notices/inbox");
    return res.data;
  }

  async markInboxRead(notificationId: string): Promise<void> {
    await this.request(`/institutes/current/notices/inbox/${notificationId}/read`, { method: "POST" });
  }

  async logout(): Promise<void> {
    try {
      await this.request("/auth/logout", { method: "POST", retryOn401: false });
    } finally {
      await this.vault.clearAll();
    }
  }
}
