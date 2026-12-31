"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Radio, ShieldAlert, Video } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError, PaginatedResponse } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";

interface LiveRoomRow {
  id: string;
  class_session_id: string;
  branch_name: string;
  batch_name: string;
  batch_code: string;
  subject_name: string;
  teaching_mode: string;
  host_teacher_name: string;
  livekit_room_name: string;
  title: string;
  status: string;
  scheduled_start_at: string;
  scheduled_end_at: string;
  started_at: string | null;
  ended_at: string | null;
  chat_enabled: boolean;
  student_mic_allowed: boolean;
  min_attendance_duration_pct: number;
  recording_opt_in: boolean;
  max_participants: number;
  attendance_reconciled_at: string | null;
  livekit_mode: string;
}

interface SessionOption {
  id: string;
  batch_name: string;
  subject_name: string;
  teaching_mode: string;
  scheduled_start_at: string;
  status: string;
  topic: string;
}

export default function InstituteLiveClassesPage() {
  const router = useRouter();
  const { me, loading: authLoading, hasPermission } = useAuth();
  const [rooms, setRooms] = useState<LiveRoomRow[]>([]);
  const [livekitMode, setLivekitMode] = useState("LOCAL_CONTRACT_SIMULATION");
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);

  // Schedule form state
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [title, setTitle] = useState("");
  const [minPct, setMinPct] = useState(60);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [studentMic, setStudentMic] = useState(false);
  const [studentCam, setStudentCam] = useState(false);
  const [maxParticipants, setMaxParticipants] = useState(120);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState("");
  const [notice, setNotice] = useState("");

  const roleCategory = me?.active_membership?.role_category || "";
  const surface = roleCategory === "TEACHER" || roleCategory === "TEACHING_ASSISTANT" ? "teacher" : "institute";
  const canSchedule = hasPermission("live.session.host") || hasPermission("academics.manage");

  const loadData = useCallback(async (filter = statusFilter) => {
    try {
      const q = filter ? `?status=${encodeURIComponent(filter)}` : "";
      const [roomRes, sessRes] = await Promise.all([
        apiRequest<{ data: { livekit_mode: string; rooms: LiveRoomRow[] } }>(
          `/api/v1/institutes/current/live-classes/rooms${q}`,
        ),
        apiRequest<PaginatedResponse<SessionOption>>(
          "/api/v1/institutes/current/academics/sessions?page_size=50",
        ).catch(() => ({ data: [] as SessionOption[], pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 1 }, meta: { request_id: "" } })),
      ]);
      setRooms(roomRes.data.rooms);
      setLivekitMode(roomRes.data.livekit_mode);
      const usedSessionIds = new Set(roomRes.data.rooms.map((r) => r.class_session_id));
      const eligible = sessRes.data.filter(
        (s) =>
          (s.teaching_mode === "ONLINE" || s.teaching_mode === "HYBRID") &&
          s.status !== "CANCELLED" &&
          !usedSessionIds.has(s.id),
      );
      setSessions(eligible);
      if (eligible[0] && !selectedSessionId) {
        setSelectedSessionId(eligible[0].id);
      }
      setError("");
      setDenied("");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setDenied(err.message);
      } else {
        setError(err instanceof ApiClientError ? err.message : "Could not load live classrooms.");
      }
    } finally {
      setLoading(false);
    }
  }, [selectedSessionId, statusFilter]);

  useEffect(() => {
    if (!authLoading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.active_membership) return;
    let active = true;
    void (async () => {
      try {
        const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
        const [roomRes, sessRes] = await Promise.all([
          apiRequest<{ data: { livekit_mode: string; rooms: LiveRoomRow[] } }>(
            `/api/v1/institutes/current/live-classes/rooms${q}`,
          ),
          apiRequest<PaginatedResponse<SessionOption>>(
            "/api/v1/institutes/current/academics/sessions?page_size=50",
          ).catch(() => ({ data: [] as SessionOption[], pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 1 }, meta: { request_id: "" } })),
        ]);
        if (!active) return;
        setRooms(roomRes.data.rooms);
        setLivekitMode(roomRes.data.livekit_mode);
        const usedIds = new Set(roomRes.data.rooms.map((r) => r.class_session_id));
        const eligible = sessRes.data.filter(
          (s) =>
            (s.teaching_mode === "ONLINE" || s.teaching_mode === "HYBRID") &&
            s.status !== "CANCELLED" &&
            !usedIds.has(s.id),
        );
        setSessions(eligible);
        if (eligible[0]) setSelectedSessionId((prev) => prev || eligible[0].id);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setDenied(err.message);
        } else {
          setError(err instanceof ApiClientError ? err.message : "Could not load live classrooms.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, me, router, statusFilter]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/v1/institutes/current/live-classes/rooms", {
        method: "POST",
        body: {
          class_session_id: selectedSessionId,
          title,
          min_attendance_duration_pct: minPct,
          chat_enabled: chatEnabled,
          student_mic_allowed: studentMic,
          student_camera_allowed: studentCam,
          max_participants: maxParticipants,
          recording_opt_in: false,
        },
      });
      setTitle("");
      setShowSchedule(false);
      setNotice("Live classroom scheduled and bound to class session.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to schedule live classroom.");
    } finally {
      setBusy(false);
    }
  };

  const handleStartRoom = async (roomId: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/start`, {
        method: "POST",
        body: {},
      });
      setNotice("Live classroom is now LIVE. Enrolled students may request short-lived join tokens.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not start live room.");
    } finally {
      setBusy(false);
    }
  };

  if (denied) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={denied} returnHref={surface === "teacher" ? "/teacher" : "/institute"} />
      </AppShell>
    );
  }

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: me?.active_membership?.institute_name || "Institute" },
          { label: "Live Classrooms" },
        ]}
        title="Live Interactive Classrooms"
        description="Schedule, host, and moderate ONLINE and HYBRID classrooms with backend-issued short-lived LiveKit credentials and duration-verified attendance reconciliation."
        action={
          canSchedule ? (
            <button
              type="button"
              onClick={() => setShowSchedule((v) => !v)}
              className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
            >
              {showSchedule ? "Close Scheduler" : "+ Schedule Live Room"}
            </button>
          ) : null
        }
      />

      {/* Honest LiveKit Infrastructure Mode Disclosure */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-[#374151]">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#1B439B]" />
          <span>
            {livekitMode === "LIVEKIT_SERVER"
              ? "Connected to configured LiveKit SFU server. Short-lived HS256 JWT credentials and raw-body signed webhooks active."
              : "Running in Local Contract Simulation mode (no livekit-server binary/Docker installed on host). Short-lived LiveKit HS256 JWT issuance, signed webhook verification, moderation controls, and attendance reconciliation run against live PostgreSQL 18; live WebRTC audio/video media transport activates when pointed at a LiveKit SFU."}
          </span>
        </div>
        <StatusBadge label={livekitMode} />
      </div>

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={() => loadData()} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {showSchedule ? (
        <form
          onSubmit={handleSchedule}
          className="mb-6 rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-[#14171A]">Bind Live Classroom to Scheduled Session</h2>
            <p className="text-xs text-[#717680]">
              Only ONLINE or HYBRID class sessions can host a live room. Create new sessions in Timetable &amp; Classes first if none appear below.
            </p>
          </div>
          {sessions.length === 0 ? (
            <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2.5 text-xs text-[#92400E]">
              All currently scheduled ONLINE/HYBRID class sessions already have live rooms bound. Create a new ONLINE or HYBRID session under{" "}
              <Link href="/institute/timetable" className="font-semibold underline">
                Timetable &amp; Classes
              </Link>
              .
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#374151]">Class Session (ONLINE / HYBRID)</span>
                <select
                  required
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full rounded-lg border border-[#D8D7D1] bg-white px-3 py-2 text-sm"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.teaching_mode}] {s.subject_name} — {s.batch_name} ({new Date(s.scheduled_start_at).toLocaleString()})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#374151]">Classroom Display Title</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional custom room title"
                  className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#374151]">
                  Minimum Online Presence % for PRESENT Recommendation
                </span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={minPct}
                  onChange={(e) => setMinPct(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#374151]">Max Participants (Pilot Cap ≤ 120)</span>
                <input
                  type="number"
                  min={2}
                  max={500}
                  value={maxParticipants}
                  onChange={(e) => setMaxParticipants(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D8D7D1] px-3 py-2 text-sm font-mono"
                />
              </label>
              <div className="md:col-span-2 flex flex-wrap gap-5 pt-1 text-xs text-[#374151]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={chatEnabled} onChange={(e) => setChatEnabled(e.target.checked)} />
                  Moderated Chat Enabled
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={studentMic} onChange={(e) => setStudentMic(e.target.checked)} />
                  Allow Student Mic on Join
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={studentCam} onChange={(e) => setStudentCam(e.target.checked)} />
                  Allow Student Camera on Join
                </label>
                <span className="text-[#717680]">
                  Recording egress is disabled &amp; deferred to Gate H2 (T-H03).
                </span>
              </div>
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSchedule(false)}
                  className="rounded-lg border border-[#D8D7D1] px-3.5 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  {busy ? "Scheduling..." : "Create Live Room"}
                </button>
              </div>
            </div>
          )}
        </form>
      ) : null}

      {/* Filter Bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["", "LIVE", "SCHEDULED", "ENDED", "CANCELLED"].map((st) => (
          <button
            key={st || "ALL"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              statusFilter === st
                ? "border-[#1B439B] bg-[#1B439B] text-white"
                : "border-[#D8D7D1] bg-white text-[#374151] hover:border-[#1B439B]"
            }`}
          >
            {st || "All Rooms"}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : rooms.length === 0 ? (
        <EmptyState
          title="No live classrooms found"
          description="Schedule a live classroom bound to an ONLINE or HYBRID class session to open the host studio."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rooms.map((r) => (
            <div
              key={r.id}
              className="flex flex-col justify-between rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {r.status === "LIVE" ? (
                        <Radio className="h-4 w-4 text-[#166534]" />
                      ) : (
                        <Video className="h-4 w-4 text-[#717680]" />
                      )}
                      <h3 className="text-sm font-semibold text-[#14171A]">{r.title}</h3>
                    </div>
                    <p className="mt-0.5 text-xs text-[#717680]">
                      {r.subject_name} · {r.batch_name} ({r.batch_code}) · {r.branch_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge label={r.status} />
                    <StatusBadge label={r.teaching_mode} />
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3 text-xs">
                  <div>
                    <dt className="text-[#717680]">Host Teacher</dt>
                    <dd className="font-medium text-[#14171A]">{r.host_teacher_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[#717680]">Attendance Rule</dt>
                    <dd className="font-mono font-medium text-[#14171A]">
                      ≥ {r.min_attendance_duration_pct}% live presence
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#717680]">Scheduled</dt>
                    <dd className="font-mono text-[#374151]">
                      {new Date(r.scheduled_start_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#717680]">Reconciliation</dt>
                    <dd className="text-[#374151]">
                      {r.attendance_reconciled_at ? "Synced to Draft Register" : "Pending Review"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E5E0] pt-3">
                <span className="font-mono text-[11px] text-[#717680]">Room: {r.livekit_room_name}</span>
                <div className="flex items-center gap-2">
                  {r.status === "SCHEDULED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleStartRoom(r.id)}
                      className="rounded-lg border border-[#1B439B] bg-white px-3 py-1.5 text-xs font-medium text-[#1B439B] hover:bg-[#EEF3FF]"
                    >
                      Start Live Class
                    </button>
                  ) : null}
                  <Link
                    href={`/institute/live-classes/${r.id}`}
                    className="rounded-lg bg-[#1B439B] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                  >
                    {r.status === "ENDED" ? "Review & Reconcile →" : "Open Host Studio →"}
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
