"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  ShieldAlert,
  Trash2,
  UserX,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";
import { LiveKitVideoStage } from "@/components/live/LiveKitVideoStage";

interface LiveRoomDetail {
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
  student_camera_allowed: boolean;
  screen_share_allowed: boolean;
  min_attendance_duration_pct: number;
  recording_opt_in: boolean;
  max_participants: number;
  attendance_reconciled_at: string | null;
  livekit_mode: string;
}

interface ParticipantRow {
  id: string;
  membership_id: string;
  participant_identity: string;
  display_name: string;
  participant_role: string;
  is_connected: boolean;
  join_count: number;
  reconnect_count: number;
  total_duration_seconds: number;
  is_audio_muted_by_host: boolean;
  is_video_muted_by_host: boolean;
  was_kicked: boolean;
  kicked_reason: string;
}

interface ChatRow {
  id: string;
  sender_display_name: string;
  sender_role: string;
  body: string;
  is_deleted: boolean;
  created_at: string;
}

interface HandRow {
  id: string;
  participant_membership_id: string;
  participant_display_name: string;
  status: string;
  note: string;
  raised_at: string;
}

interface ModEventRow {
  id: string;
  actor_name: string;
  action_type: string;
  reason: string;
  created_at: string;
}

interface RoomBundle {
  room: LiveRoomDetail;
  is_host: boolean;
  livekit_mode: string;
  participants: ParticipantRow[];
  chat_messages: ChatRow[];
  hand_raises: HandRow[];
  moderation_events: ModEventRow[];
}

interface JoinTokenBundle {
  livekit_room_name: string;
  ws_url: string;
  livekit_mode: string;
  token: string;
  token_jti: string;
  participant_identity: string;
  participant_role: string;
  expires_at: string;
}

interface AttendanceRecommendation {
  enrollment_id: string;
  student_name: string;
  admission_number: string;
  join_count: number;
  reconnect_count: number;
  attended_seconds: number;
  presence_pct: number;
  was_kicked: boolean;
  recommended_status: string;
  rationale: string;
}

interface ReconcilePayload {
  room_duration_seconds: number;
  min_attendance_duration_pct: number;
  applied_to_draft: boolean;
  register_id: string | null;
  register_status: string | null;
  teacher_finalization_required: boolean;
  recommendations: AttendanceRecommendation[];
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export default function LiveRoomHostStudioPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params?.roomId;
  const router = useRouter();
  const { me, loading: authLoading } = useAuth();

  const [bundle, setBundle] = useState<RoomBundle | null>(null);
  const [joinToken, setJoinToken] = useState<JoinTokenBundle | null>(null);
  const [reconcile, setReconcile] = useState<ReconcilePayload | null>(null);

  // Local studio media controls (pre-flight & in-room)
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [kickTarget, setKickTarget] = useState<ParticipantRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState("");
  const [notice, setNotice] = useState("");

  const roleCategory = me?.active_membership?.role_category || "";
  const surface = roleCategory === "TEACHER" || roleCategory === "TEACHING_ASSISTANT" ? "teacher" : "institute";

  const loadBundle = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ data: RoomBundle }>(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}`,
      );
      setBundle(res.data);
      if (res.data.room.started_at && res.data.is_host) {
        const rec = await apiRequest<{ data: ReconcilePayload }>(
          `/api/v1/institutes/current/live-classes/rooms/${roomId}/attendance-reconcile`,
        ).catch(() => null);
        if (rec) setReconcile(rec.data);
      }
      setError("");
      setDenied("");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setDenied(err.message);
      } else {
        setError(err instanceof ApiClientError ? err.message : "Could not load live classroom studio.");
      }
    } finally {
      setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (!authLoading && !me) {
      router.replace("/login");
      return;
    }
    if (!me?.active_membership || !roomId) return;
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: RoomBundle }>(
          `/api/v1/institutes/current/live-classes/rooms/${roomId}`,
        );
        if (!active) return;
        setBundle(res.data);
        if (res.data.room.started_at && res.data.is_host) {
          const rec = await apiRequest<{ data: ReconcilePayload }>(
            `/api/v1/institutes/current/live-classes/rooms/${roomId}/attendance-reconcile`,
          ).catch(() => null);
          if (active && rec) setReconcile(rec.data);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setDenied(err.message);
        } else {
          setError(err instanceof ApiClientError ? err.message : "Could not load live classroom studio.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, me, roomId, router]);

  const handleStart = async () => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/start`, { method: "POST" });
      setNotice("Live classroom started. Enrolled batch students can now request join tokens.");
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to start classroom.");
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/end`, { method: "POST" });
      setConfirmEnd(false);
      setJoinToken(null);
      setNotice("Live classroom ended. Review online presence durations below and apply to draft attendance.");
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to end classroom.");
    } finally {
      setBusy(false);
    }
  };

  const handleConnectStudio = async () => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const tokRes = await apiRequest<{ data: JoinTokenBundle }>(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}/join-token`,
        { method: "POST", body: { client_platform: "web" } },
      );
      setJoinToken(tokRes.data);
      if (bundle?.room.status === "LIVE") {
        await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/presence`, {
          method: "POST",
          body: { event_type: "JOINED" },
        });
      }
      setNotice(`Short-lived LiveKit host token minted (${tokRes.data.participant_identity}).`);
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not mint LiveKit host token.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleControl = async (field: "chat_enabled" | "student_mic_allowed" | "student_camera_allowed" | "screen_share_allowed", nextVal: boolean) => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/controls`, {
        method: "PATCH",
        body: { [field]: nextVal },
      });
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to update room controls.");
    } finally {
      setBusy(false);
    }
  };

  const handleModerateParticipant = async (
    membershipId: string,
    action: "MUTE_AUDIO" | "UNMUTE_AUDIO" | "MUTE_VIDEO" | "KICK_PARTICIPANT",
    reason = "",
  ) => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}/participants/${membershipId}/moderate`,
        { method: "POST", body: { action, reason } },
      );
      setKickTarget(null);
      setNotice(`Applied moderation action: ${action.replaceAll("_", " ")}.`);
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Moderation action failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || !chatInput.trim()) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/chat`, {
        method: "POST",
        body: { body: chatInput },
      });
      setChatInput("");
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not send chat message.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChat = async (messageId: string) => {
    if (!roomId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/chat/${messageId}/delete`, {
        method: "POST",
        body: { reason: "Removed by host teacher" },
      });
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not remove chat message.");
    } finally {
      setBusy(false);
    }
  };

  const handleResolveHand = async (handId: string, action: "CALL_ON" | "DISMISS") => {
    if (!roomId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/hands/${handId}/resolve`, {
        method: "POST",
        body: { action },
      });
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not update raised hand.");
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAttendance = async () => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiRequest<{ data: ReconcilePayload }>(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}/attendance-reconcile`,
        { method: "POST", body: { apply_to_draft: true } },
      );
      setReconcile(res.data);
      setNotice(
        "Online participation recommendations written to DRAFT attendance register. Open the register to review and finalize.",
      );
      await loadBundle();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Attendance reconciliation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckRecordingGate = async () => {
    if (!roomId) return;
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/recording`, {
        method: "POST",
      });
    } catch (err) {
      setNotice(
        err instanceof ApiClientError
          ? `Recording Gate Enforced (${err.status}): ${err.message}`
          : "Recording egress is deferred to Gate H2 (T-H03).",
      );
      await loadBundle();
    }
  };

  if (denied) {
    return (
      <AppShell surface={surface}>
        <PermissionDeniedView contextLabel={denied} returnHref="/institute/live-classes" />
      </AppShell>
    );
  }

  if (loading || !bundle) {
    return (
      <AppShell surface={surface}>
        <LoadingSkeleton rows={6} />
      </AppShell>
    );
  }

  const { room, participants, chat_messages: chatMessages, hand_raises: handRaises, moderation_events: modEvents } =
    bundle;
  const activeHands = handRaises.filter((h) => h.status === "RAISED");

  return (
    <AppShell surface={surface}>
      <PageHeader
        breadcrumbs={[
          { label: "Live Classrooms", href: "/institute/live-classes" },
          { label: room.title },
        ]}
        title={room.title}
        description={`${room.subject_name} · ${room.batch_name} (${room.batch_code}) · ${room.branch_name} · Host: ${room.host_teacher_name}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={room.status} />
            <StatusBadge label={bundle.livekit_mode} />
            {room.status === "SCHEDULED" ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleStart}
                className="rounded-lg bg-[#1B439B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#15357A]"
              >
                Start Live Class
              </button>
            ) : null}
            {room.status === "LIVE" ? (
              confirmEnd ? (
                <div className="flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1">
                  <span className="text-xs font-medium text-[#991B1B]">End for all?</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleEnd}
                    className="rounded bg-[#991B1B] px-2 py-1 text-xs font-medium text-white"
                  >
                    Confirm End
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEnd(false)}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-2 py-1 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEnd(true)}
                  className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  End Classroom
                </button>
              )
            ) : null}
          </div>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadBundle} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Main Stage + Moderation + Attendance Reconciliation */}
        <div className="space-y-6 xl:col-span-2">
          {/* Studio Stage & Pre-Flight Controls */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className={`h-4 w-4 ${room.status === "LIVE" ? "text-[#166534]" : "text-[#717680]"}`} />
                <h2 className="text-sm font-semibold text-[#14171A]">Host Classroom Stage &amp; Media Controls</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckRecordingGate}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#525866] hover:border-[#1B439B]"
                >
                  Recording (Deferred T-H03)
                </button>
                <button
                  type="button"
                  onClick={loadBundle}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
                >
                  Refresh Roster
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#14171A] shadow-sm p-5 text-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wider text-[#717680]">
                    {bundle.livekit_mode === "LIVEKIT_SERVER" ? "LiveKit SFU Stage" : "LiveKit Contract Simulation Stage"}
                  </p>
                  <p className="mt-1 text-base font-semibold text-white">{room.title}</p>
                  <p className="font-mono text-xs text-[#717680]">
                    Room ID: {room.livekit_room_name} · Connected:{" "}
                    {participants.filter((p) => p.is_connected).length} / {room.max_participants}
                  </p>
                </div>
                {room.status !== "ENDED" && room.status !== "CANCELLED" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConnectStudio}
                    className="rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15357A]"
                  >
                    {joinToken ? "Refresh Short-Lived Token" : "Mint Host Token & Connect"}
                  </button>
                ) : null}
              </div>

              {joinToken ? (
                <div className="grid gap-3 rounded-lg border border-slate-700 bg-slate-900/80 p-3 text-xs sm:grid-cols-3">
                  <div className="min-w-0">
                    <p className="text-[#717680]">Opaque Identity (Zero PII)</p>
                    <p className="truncate font-mono text-emerald-300" title={joinToken.participant_identity}>
                      {joinToken.participant_identity}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[#717680]">Token Expires (≤ 5 min)</p>
                    <p className="font-mono text-slate-200">
                      {new Date(joinToken.expires_at).toLocaleTimeString()}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[#717680]">Signaling Endpoint</p>
                    <p className="truncate font-mono text-slate-300" title={joinToken.ws_url}>
                      {joinToken.ws_url}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-xs text-slate-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                  <span>
                    Pre-flight ready. Mint a backend-issued short-lived LiveKit host JWT before publishing audio, video, or screen share.
                  </span>
                </div>
              )}

              {/* Local Device Controls + Room Policy Toggles */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setMicOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    micOn ? "bg-slate-800 text-white" : "bg-rose-950/70 text-rose-200"
                  }`}
                >
                  {micOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  {micOn ? "Host Mic Ready" : "Host Mic Muted"}
                </button>
                <button
                  type="button"
                  onClick={() => setCamOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    camOn ? "bg-slate-800 text-white" : "bg-slate-900 text-[#717680]"
                  }`}
                >
                  {camOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
                  {camOn ? "Camera Ready" : "Camera Off"}
                </button>
                <button
                  type="button"
                  onClick={() => setScreenSharing((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    screenSharing ? "bg-[#1B439B] text-white" : "bg-slate-900 text-slate-300"
                  }`}
                >
                  <MonitorUp className="h-3.5 w-3.5" />
                  {screenSharing ? "Sharing Screen" : "Share Screen"}
                </button>
              </div>
            </div>

            {/* Real LiveKit WebRTC Video/Audio/Screen-Share Stage */}
            <LiveKitVideoStage
              wsUrl={joinToken?.ws_url || ""}
              token={joinToken?.token || null}
              livekitMode={bundle.livekit_mode}
              isHost={true}
              roomTitle={room.title}
              canPublishAudio={true}
              canPublishVideo={true}
            />

            {/* Host Room Policy Controls */}
            {room.status !== "ENDED" && room.status !== "CANCELLED" ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3 text-xs">
                <span className="font-semibold text-[#14171A]">Participant Policies:</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleControl("chat_enabled", !room.chat_enabled)}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 font-medium text-[#14171A] hover:border-[#1B439B]"
                >
                  Chat: {room.chat_enabled ? "Enabled" : "Paused"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleControl("student_mic_allowed", !room.student_mic_allowed)}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 font-medium text-[#14171A] hover:border-[#1B439B]"
                >
                  Student Mic: {room.student_mic_allowed ? "Allowed" : "Muted by Default"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleControl("student_camera_allowed", !room.student_camera_allowed)}
                  className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 font-medium text-[#14171A] hover:border-[#1B439B]"
                >
                  Student Cam: {room.student_camera_allowed ? "Allowed" : "Off by Default"}
                </button>
              </div>
            ) : null}
          </section>

          {/* Participants Roster & Moderation */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#1B439B]" />
                <h2 className="text-sm font-semibold text-[#14171A]">
                  Participants &amp; Moderation ({participants.length})
                </h2>
              </div>
              <span className="font-mono text-xs text-[#717680]">
                {participants.filter((p) => p.is_connected).length} online now
              </span>
            </div>

            {kickTarget ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs">
                <span className="font-medium text-[#991B1B]">
                  Remove {kickTarget.display_name} from this live classroom and block re-entry?
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleModerateParticipant(kickTarget.membership_id, "KICK_PARTICIPANT", "Removed by host teacher")
                    }
                    className="rounded bg-[#991B1B] px-2.5 py-1 font-medium text-white"
                  >
                    Confirm Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setKickTarget(null)}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {participants.length === 0 ? (
              <p className="text-xs text-[#717680]">No participants have joined this classroom yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E6E5E0] text-[#717680]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Participant</th>
                      <th className="py-2 pr-3 font-medium">Role</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">Duration / Reconnects</th>
                      <th className="py-2 text-right font-medium">Host Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {participants.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[#14171A]">{p.display_name}</p>
                          <p className="font-mono text-[10px] text-[#717680]">{p.participant_identity}</p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge label={p.participant_role} />
                        </td>
                        <td className="py-2.5 pr-3">
                          {p.was_kicked ? (
                            <StatusBadge label="REVOKED" />
                          ) : p.is_connected ? (
                            <StatusBadge label="CONNECTED" />
                          ) : (
                            <StatusBadge label="LEFT" variant="neutral" />
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#374151]">
                          {formatDuration(p.total_duration_seconds)} · {p.reconnect_count} reconnect(s)
                        </td>
                        <td className="py-2.5 text-right">
                          {room.status === "LIVE" && p.participant_role === "STUDENT" && !p.was_kicked ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleModerateParticipant(
                                    p.membership_id,
                                    p.is_audio_muted_by_host ? "UNMUTE_AUDIO" : "MUTE_AUDIO",
                                  )
                                }
                                className="rounded-lg border border-[#D8D7D1] px-2 py-1 text-[11px] font-medium text-[#14171A] hover:border-[#1B439B]"
                              >
                                {p.is_audio_muted_by_host ? "Allow Mic" : "Mute Mic"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setKickTarget(p)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-medium text-[#991B1B]"
                              >
                                <UserX className="h-3 w-3" />
                                Kick
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#9CA3AF]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Honest Online Attendance Reconciliation */}
          {reconcile ? (
            <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#14171A]">
                    Online Attendance Reconciliation (Duration-Verified)
                  </h2>
                  <p className="text-xs text-[#717680]">
                    Class duration: {formatDuration(reconcile.room_duration_seconds)} · Threshold: ≥{" "}
                    {reconcile.min_attendance_duration_pct}% non-overlapping presence for PRESENT. Brief room entry is never auto-marked PRESENT.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {reconcile.register_status ? <StatusBadge label={reconcile.register_status} /> : null}
                  {reconcile.register_status !== "FINALIZED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleApplyAttendance}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Apply to Draft Register
                    </button>
                  ) : null}
                  <Link
                    href={`/institute/attendance?session=${room.class_session_id}`}
                    className="rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#14171A] hover:border-[#1B439B]"
                  >
                    Open Attendance Register →
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E6E5E0] text-[#717680]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Student</th>
                      <th className="py-2 pr-3 font-medium">Presence</th>
                      <th className="py-2 pr-3 font-medium">Reconnects</th>
                      <th className="py-2 pr-3 font-medium">Recommended</th>
                      <th className="py-2 font-medium">Evidence Rationale</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E5E0]">
                    {reconcile.recommendations.map((rec) => (
                      <tr key={rec.enrollment_id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[#14171A]">{rec.student_name}</p>
                          <p className="font-mono text-[10px] text-[#717680]">{rec.admission_number}</p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#14171A]">
                          {formatDuration(rec.attended_seconds)} ({rec.presence_pct}%)
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[#525866]">{rec.reconnect_count}</td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge label={rec.recommended_status} />
                        </td>
                        <td className="py-2.5 text-[#525866]">{rec.rationale}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>

        {/* Right Rail: Raise Hand Queue + Moderated Chat + Audit Log */}
        <div className="space-y-6">
          {/* Raise Hand Queue */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Hand className="h-4 w-4 text-[#1B439B]" />
                <h2 className="text-sm font-semibold text-[#14171A]">
                  Raise-Hand Queue ({activeHands.length})
                </h2>
              </div>
            </div>
            {activeHands.length === 0 ? (
              <p className="text-xs text-[#717680]">No active raised hands.</p>
            ) : (
              <div className="space-y-2">
                {activeHands.map((h) => (
                  <div key={h.id} className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#14171A]">{h.participant_display_name}</p>
                      <StatusBadge label={h.status} />
                    </div>
                    {h.note ? <p className="text-xs text-[#525866]">{h.note}</p> : null}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolveHand(h.id, "CALL_ON")}
                        className="rounded bg-[#1B439B] px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        Call On
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolveHand(h.id, "DISMISS")}
                        className="rounded-lg border border-[#D8D7D1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151]"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Moderated Chat */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#1B439B]" />
                <h2 className="text-sm font-semibold text-[#14171A]">Moderated Chat</h2>
              </div>
              <StatusBadge label={room.chat_enabled ? "OPEN" : "PAUSED"} variant={room.chat_enabled ? "success" : "warning"} />
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-[#717680]">No chat messages yet.</p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="rounded bg-white p-2.5 shadow-xs border border-[#E6E5E0]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#14171A]">
                        {m.sender_display_name}{" "}
                        <span className="font-normal text-[#717680]">({m.sender_role})</span>
                      </span>
                      {!m.is_deleted && room.status === "LIVE" ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteChat(m.id)}
                          aria-label="Remove message"
                          className="text-[#9CA3AF] hover:text-[#991B1B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                    <p className={`mt-1 text-xs ${m.is_deleted ? "italic text-[#9CA3AF]" : "text-[#374151]"}`}>
                      {m.body}
                    </p>
                  </div>
                ))
              )}
            </div>

            {room.status === "LIVE" ? (
              <form onSubmit={handleSendChat} className="flex gap-2">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Post announcement or answer..."
                  className="flex-1 rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !chatInput.trim()}
                  className="rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                >
                  Send
                </button>
              </form>
            ) : null}
          </section>

          {/* Moderation Audit Trail */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-5 space-y-2.5">
            <h2 className="text-sm font-semibold text-[#14171A]">Immutable Moderation Log ({modEvents.length})</h2>
            {modEvents.length === 0 ? (
              <p className="text-xs text-[#717680]">No moderation events recorded yet.</p>
            ) : (
              <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                {modEvents.slice(0, 12).map((ev) => (
                  <div key={ev.id} className="border-b border-[#E6E5E0] pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#14171A]">{ev.action_type.replaceAll("_", " ")}</span>
                      <span className="font-mono text-[10px] text-[#717680]">
                        {new Date(ev.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#717680]">
                      {ev.actor_name}
                      {ev.reason ? ` — ${ev.reason}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
