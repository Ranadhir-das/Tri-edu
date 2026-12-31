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

export interface MobileVerifiedWard {
  id: string;
  student_membership_id: string;
  student_name: string;
  student_email?: string;
  relationship_type: string;
  status?: string;
  verified_at?: string | null;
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
  topic?: string;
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
    countable_sessions?: number;
    attendance_percentage: number | null;
    formula_rule?: string;
  };
  records: Array<{
    id: string;
    session_start_at: string;
    batch_name: string;
    subject_name: string;
    admission_number?: string;
    status: string;
    qr_checked_in: boolean;
    marked_at?: string | null;
    note?: string;
  }>;
}

export interface MobileFeeInstallment {
  id: string;
  installment_number: number;
  label: string;
  due_date: string;
  amount_due: string;
  amount_paid: string;
  balance: string;
  status: string;
}

export interface MobileFeeLedgerPayload {
  summary: {
    currency: string;
    total_payable: string;
    total_concessions?: string;
    total_paid: string;
    outstanding_balance: string;
    agreement_count: number;
  } | null;
  agreements: Array<{
    id: string;
    agreement_number: string;
    plan_name_snapshot: string;
    admission_number?: string;
    branch_code?: string;
    components_snapshot?: Array<{ label: string; amount: string; component_type: string }>;
    net_payable_amount: string;
    paid_amount: string;
    outstanding_balance: string;
    status: string;
    installments?: MobileFeeInstallment[];
  }>;
  payments: Array<{
    id: string;
    amount: string;
    currency: string;
    payment_date: string;
    payment_method: string;
    reference_number?: string;
    verification_label?: string;
    status: string;
    receipt_id: string | null;
    receipt_number: string | null;
    notes?: string;
  }>;
}

export interface MobileInboxPayload {
  unread_count: number;
  notifications: Array<{
    id: string;
    notice?: string | null;
    category: string;
    title: string;
    body: string;
    is_read: boolean;
    read_at?: string | null;
    created_at: string;
  }>;
}

export interface MobileResourceRow {
  id: string;
  title: string;
  description: string;
  chapter: string;
  subject_name: string;
  resource_type: string;
  allow_offline_download: boolean;
  offline_ttl_days: number;
  external_url: string;
  current_file_summary: {
    id: string;
    original_filename: string;
    file_size_bytes: number;
    sha256_checksum: string;
    is_downloadable: boolean;
  } | null;
}

export interface MobileOfflineManifestItem {
  entitlement_id: string;
  resource_id: string;
  title: string;
  subject_name: string;
  file_asset_id: string;
  filename: string;
  file_size_bytes: number;
  sha256_checksum: string;
  expires_at: string | null;
  revoked: boolean;
}

export interface MobileAssignmentRow {
  id: string;
  title: string;
  subject_name: string;
  batch_name: string;
  due_at: string;
  max_marks: string | null;
  status: string;
  submission_count?: number;
  graded_count?: number;
}

export interface MobileStudentExamRow {
  id: string;
  title: string;
  subject_name: string;
  duration_minutes: number;
  max_marks: string;
  max_attempts: number;
  derived_window_state: string;
  question_count: number;
  student_attempts_used: number;
  active_attempt_id: string | null;
  accommodation_extra_minutes: number;
}

export interface MobileWardHomeworkRow {
  assignment_id?: string;
  title?: string;
  assignment_title?: string;
  subject_name: string;
  batch_name?: string;
  due_at: string;
  completion_status?: string;
  submission_status?: string;
  is_late: boolean;
  submitted_at?: string | null;
  published_marks: string | null;
  max_marks: string | null;
  published_feedback: string | null;
}

export interface MobileScheduledExamItem {
  id: string;
  title: string;
  subject_name: string;
  exam_type: string;
  opens_at: string;
  closes_at: string;
  duration_minutes: number;
  max_marks: string;
  passing_marks: string;
  status: string;
  window_state: "UPCOMING" | "OPEN" | "CLOSED" | string;
  student_attempt_status: string;
}

export interface MobileAcademicProgress {
  student_profile?: {
    full_name: string;
    admission_number: string;
    branch_name: string;
    branch_code: string;
    batches: Array<{ id: string; code: string; name: string; course_name: string }>;
  } | null;
  assessment_count: number;
  total_published_records: number;
  average_percentage: string | null;
  subject_performance: Array<{ subject_name: string; assessment_count: number; average_percentage: string }>;
  exam_schedule?: MobileScheduledExamItem[];
  homework_summary: { total: number; submitted: number; graded: number };
  published_results: Array<{
    id: string;
    exam_id?: string;
    exam_title: string;
    subject_name: string;
    max_marks: string;
    obtained_marks: string | null;
    percentage: string | null;
    grade_label: string;
    outcome: string;
    approved_feedback: string;
    publication_version?: number;
    published_at?: string | null;
    revision_count: number;
  }>;
}

export interface MobileLiveRoom {
  id: string;
  class_session_id: string;
  branch_name: string;
  batch_name: string;
  subject_name: string;
  teaching_mode: string;
  host_teacher_name: string;
  livekit_room_name: string;
  title: string;
  status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  chat_enabled: boolean;
  student_mic_allowed: boolean;
  min_attendance_duration_pct: number;
  livekit_mode: string;
}

export interface MobileLiveJoinGrant {
  room_id: string;
  livekit_room_name: string;
  ws_url: string;
  livekit_mode: string;
  token: string;
  token_jti: string;
  participant_identity: string;
  participant_role: string;
  expires_at: string;
}

export interface MobileLiveChatMessage {
  id: string;
  sender_name: string;
  sender_role: string;
  body: string;
  is_deleted: boolean;
  created_at: string;
}

export interface MobileLiveRoomDetail {
  room: MobileLiveRoom;
  chat_messages: MobileLiveChatMessage[];
  active_hands: Array<{
    id: string;
    student_name: string;
    note: string;
    status: string;
    raised_at: string;
  }>;
}

export interface MobileAttemptQuestion {
  index: number;
  version_item_id: string;
  question_type: string;
  prompt_text: string;
  marks: string;
  negative_marks: string;
  multi_select_rule: string | null;
  options: Array<{ id: string; text: string }>;
  saved_answer: {
    selected_option_ids: string[];
    numeric_answer_text: string;
    descriptive_answer_text: string;
    marked_for_review: boolean;
    client_seq: number;
  };
}

export interface MobileAttemptPayload {
  id: string;
  exam_id: string;
  exam_title: string;
  instructions: string;
  attempt_number: number;
  status: string;
  attempt_version: number;
  effective_duration_minutes: number;
  accommodation_extra_minutes: number;
  remaining_seconds: number;
  submitted_at: string | null;
  max_marks: string;
  questions: MobileAttemptQuestion[];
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

  async getVerifiedWards(): Promise<MobileVerifiedWard[]> {
    const res = await this.request<{ data: MobileVerifiedWard[] }>(
      "/institutes/current/guardian-links/my-wards",
    );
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

  // ---- Gate G Connected LMS, Assignments, Assessments & Offline Endpoints ----

  async getResources(): Promise<MobileResourceRow[]> {
    const res = await this.request<{ data: MobileResourceRow[] }>("/institutes/current/content/resources");
    return res.data;
  }

  async getOfflineManifest(): Promise<MobileOfflineManifestItem[]> {
    const res = await this.request<{ data: { items: MobileOfflineManifestItem[] } }>(
      "/institutes/current/content/offline-manifest",
    );
    return res.data.items;
  }

  async downloadPrivateFileBytes(fileAssetId: string): Promise<Uint8Array> {
    const creds = await this.vault.read();
    const headers: Record<string, string> = {};
    if (creds?.accessToken) headers.Authorization = `Bearer ${creds.accessToken}`;
    const resp = await this.fetchImpl(
      `${this.baseUrl}/institutes/current/content/files/${fileAssetId}/download`,
      { method: "GET", headers },
    );
    if (!resp.ok) {
      throw new MobileApiError(`Download denied (${resp.status})`, "download_denied", resp.status);
    }
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  }

  async getAssignments(): Promise<MobileAssignmentRow[]> {
    const res = await this.request<{ data: MobileAssignmentRow[] }>("/institutes/current/assignments");
    return res.data;
  }

  async submitAssignment(
    assignmentId: string,
    payload: { answer_text: string; idempotency_key: string },
  ): Promise<{ submission: { id: string; status: string; current_version_number: number } }> {
    const res = await this.request<{
      data: { submission: { id: string; status: string; current_version_number: number } };
    }>(`/institutes/current/assignments/${assignmentId}/submit`, { method: "POST", body: payload });
    return res.data;
  }

  async gradeSubmission(
    submissionId: string,
    payload: { marks_obtained: string | null; student_feedback: string; publish_feedback: boolean },
  ): Promise<void> {
    await this.request(`/institutes/current/assignments/submissions/${submissionId}/grade`, {
      method: "POST",
      body: payload,
    });
  }

  async getWardHomework(studentMembershipId: string): Promise<MobileWardHomeworkRow[]> {
    const res = await this.request<{ data: { homework: MobileWardHomeworkRow[] } }>(
      `/institutes/current/assignments/wards/${studentMembershipId}`,
    );
    return res.data.homework;
  }

  async getExams(): Promise<MobileStudentExamRow[]> {
    const res = await this.request<{ data: MobileStudentExamRow[] }>("/institutes/current/assessments/exams");
    return res.data;
  }

  async startOrResumeAttempt(examId: string): Promise<MobileAttemptPayload> {
    const res = await this.request<{ data: MobileAttemptPayload }>(
      `/institutes/current/assessments/exams/${examId}/start`,
      { method: "POST" },
    );
    return res.data;
  }

  async getAttemptDetail(attemptId: string): Promise<MobileAttemptPayload> {
    const res = await this.request<{ data: MobileAttemptPayload }>(
      `/institutes/current/assessments/attempts/${attemptId}`,
    );
    return res.data;
  }

  async autosaveAttempt(
    attemptId: string,
    payload: {
      expected_attempt_version: number;
      client_op_id: string;
      answers: Array<{
        version_item_id: string;
        selected_option_ids?: string[];
        numeric_answer_text?: string;
        descriptive_answer_text?: string;
        marked_for_review?: boolean;
        client_seq: number;
      }>;
    },
  ): Promise<{ attempt_version: number; remaining_seconds: number; expired_finalized: boolean }> {
    const res = await this.request<{
      data: { attempt_version: number; remaining_seconds: number; expired_finalized: boolean };
    }>(`/institutes/current/assessments/attempts/${attemptId}/answers`, { method: "PUT", body: payload });
    return res.data;
  }

  async submitAttempt(
    attemptId: string,
    idempotencyKey: string,
  ): Promise<{ receipt_reference: string; status: string; submitted_at: string | null }> {
    const res = await this.request<{
      data: { receipt_reference: string; status: string; submitted_at: string | null };
    }>(`/institutes/current/assessments/attempts/${attemptId}/submit`, {
      method: "POST",
      body: { idempotency_key: idempotencyKey },
    });
    return res.data;
  }

  async getMyProgress(): Promise<MobileAcademicProgress> {
    const res = await this.request<{ data: MobileAcademicProgress }>(
      "/institutes/current/assessments/my/progress",
    );
    return res.data;
  }

  async getWardProgress(studentMembershipId: string): Promise<MobileAcademicProgress> {
    const res = await this.request<{ data: MobileAcademicProgress }>(
      `/institutes/current/assessments/wards/${studentMembershipId}/progress`,
    );
    return res.data;
  }

  // ---- Gate H LiveKit Interactive Classrooms Endpoints ----

  async getLiveRooms(): Promise<{ livekit_mode: string; rooms: MobileLiveRoom[] }> {
    const res = await this.request<{ data: { livekit_mode: string; rooms: MobileLiveRoom[] } }>(
      "/institutes/current/live-classes/rooms",
    );
    return res.data;
  }

  async getLiveRoomDetail(roomId: string): Promise<MobileLiveRoomDetail> {
    const res = await this.request<{ data: MobileLiveRoomDetail }>(
      `/institutes/current/live-classes/rooms/${roomId}`,
    );
    return res.data;
  }

  async sendLiveChatMessage(roomId: string, body: string): Promise<MobileLiveChatMessage> {
    const res = await this.request<{ data: MobileLiveChatMessage }>(
      `/institutes/current/live-classes/rooms/${roomId}/chat`,
      { method: "POST", body: { body } },
    );
    return res.data;
  }

  async startLiveRoom(roomId: string): Promise<MobileLiveRoom> {
    const res = await this.request<{ data: MobileLiveRoom }>(
      `/institutes/current/live-classes/rooms/${roomId}/start`,
      { method: "POST", body: {} },
    );
    return res.data;
  }

  async endLiveRoom(roomId: string): Promise<MobileLiveRoom> {
    const res = await this.request<{ data: MobileLiveRoom }>(
      `/institutes/current/live-classes/rooms/${roomId}/end`,
      { method: "POST", body: {} },
    );
    return res.data;
  }

  async requestLiveJoinToken(
    roomId: string,
    clientPlatform: "android" | "ios" = "android",
  ): Promise<MobileLiveJoinGrant> {
    const res = await this.request<{ data: MobileLiveJoinGrant }>(
      `/institutes/current/live-classes/rooms/${roomId}/join-token`,
      { method: "POST", body: { client_platform: clientPlatform } },
    );
    return res.data;
  }

  async sendLivePresence(
    roomId: string,
    eventType: "JOINED" | "RECONNECTED" | "HEARTBEAT" | "LEFT",
  ): Promise<{ is_connected: boolean; total_duration_seconds: number }> {
    const res = await this.request<{
      data: { is_connected: boolean; total_duration_seconds: number };
    }>(`/institutes/current/live-classes/rooms/${roomId}/presence`, {
      method: "POST",
      body: { event_type: eventType },
    });
    return res.data;
  }

  async toggleLiveHandRaise(
    roomId: string,
    raiseHand: boolean,
    note = "",
  ): Promise<{ id: string; status: string } | null> {
    const res = await this.request<{ data: { id: string; status: string } | null }>(
      `/institutes/current/live-classes/rooms/${roomId}/hands`,
      { method: "POST", body: { raise_hand: raiseHand, note } },
    );
    return res.data;
  }

  async reconcileLiveAttendanceToDraft(roomId: string): Promise<{
    applied_to_draft: boolean;
    register_status: string | null;
    teacher_finalization_required: boolean;
  }> {
    const res = await this.request<{
      data: {
        applied_to_draft: boolean;
        register_status: string | null;
        teacher_finalization_required: boolean;
      };
    }>(`/institutes/current/live-classes/rooms/${roomId}/attendance-reconcile`, {
      method: "POST",
      body: { apply_to_draft: true },
    });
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
