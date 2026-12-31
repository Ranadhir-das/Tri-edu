"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Camera,
  CameraOff,
  Hand,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorBanner, LoadingSkeleton, PermissionDeniedView } from "@/components/ui/StateViews";
import { LiveKitVideoStage } from "@/components/live/LiveKitVideoStage";

interface StudentRoomBundle {
  room: {
    id: string;
    title: string;
    subject_name: string;
    batch_name: string;
    host_teacher_name: string;
    livekit_room_name: string;
    status: string;
    chat_enabled: boolean;
    student_mic_allowed: boolean;
    student_camera_allowed: boolean;
    min_attendance_duration_pct: number;
  };
  livekit_mode: string;
  participants: Array<{
    membership_id: string;
    display_name: string;
    participant_role: string;
    is_connected: boolean;
    reconnect_count: number;
    total_duration_seconds: number;
    is_audio_muted_by_host: boolean;
    was_kicked: boolean;
  }>;
  chat_messages: Array<{
    id: string;
    sender_display_name: string;
    sender_role: string;
    body: string;
    is_deleted: boolean;
  }>;
  hand_raises: Array<{
    id: string;
    participant_membership_id: string;
    status: string;
    note: string;
  }>;
}

interface StudentJoinGrant {
  ws_url: string;
  token: string;
  participant_identity: string;
  expires_at: string;
  livekit_mode: string;
}

export default function StudentLiveClassroomStagePage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params?.roomId;
  const router = useRouter();
  const { me, loading: authLoading } = useAuth();

  const [bundle, setBundle] = useState<StudentRoomBundle | null>(null);
  const [grant, setGrant] = useState<StudentJoinGrant | null>(null);
  const [joined, setJoined] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [handNote, setHandNote] = useState("");
  const [chatText, setChatText] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState("");
  const [notice, setNotice] = useState("");

  const loadRoom = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await apiRequest<{ data: StudentRoomBundle }>(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}`,
      );
      setBundle(res.data);
      setError("");
      setDenied("");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403) {
        setDenied(err.message);
      } else {
        setError(err instanceof ApiClientError ? err.message : "Could not load live classroom.");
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
        const res = await apiRequest<{ data: StudentRoomBundle }>(
          `/api/v1/institutes/current/live-classes/rooms/${roomId}`,
        );
        if (!active) return;
        setBundle(res.data);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 403) {
          setDenied(err.message);
        } else {
          setError(err instanceof ApiClientError ? err.message : "Could not load live classroom.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authLoading, me, roomId, router]);

  const handleJoin = async (reconnect = false) => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const tokRes = await apiRequest<{ data: StudentJoinGrant }>(
        `/api/v1/institutes/current/live-classes/rooms/${roomId}/join-token`,
        { method: "POST", body: { client_platform: "web" } },
      );
      setGrant(tokRes.data);
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/presence`, {
        method: "POST",
        body: { event_type: reconnect ? "RECONNECTED" : "JOINED" },
      });
      setJoined(true);
      setNotice(
        reconnect
          ? "Reconnected with a fresh short-lived LiveKit token."
          : "Joined live classroom with backend-verified short-lived credentials.",
      );
      await loadRoom();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not join live classroom.");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!roomId) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/presence`, {
        method: "POST",
        body: { event_type: "LEFT" },
      });
      setJoined(false);
      setGrant(null);
      setNotice("You left the live classroom. Participation duration has been recorded.");
      await loadRoom();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to leave cleanly.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleHand = async (raise: boolean) => {
    if (!roomId) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/hands`, {
        method: "POST",
        body: { raise_hand: raise, note: handNote },
      });
      if (raise) setHandNote("");
      setNotice(raise ? "Hand raised for the teacher." : "Hand lowered.");
      await loadRoom();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not update raised hand.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || !chatText.trim()) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/v1/institutes/current/live-classes/rooms/${roomId}/chat`, {
        method: "POST",
        body: { body: chatText },
      });
      setChatText("");
      await loadRoom();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not send message.");
    } finally {
      setBusy(false);
    }
  };

  if (denied) {
    return (
      <AppShell surface="student">
        <PermissionDeniedView contextLabel={denied} returnHref="/student/live-classes" />
      </AppShell>
    );
  }

  if (loading || !bundle) {
    return (
      <AppShell surface="student">
        <LoadingSkeleton rows={5} />
      </AppShell>
    );
  }

  const { room, participants, chat_messages: chatMessages, hand_raises: handRaises } = bundle;
  const myMemId = me?.active_membership?.id;
  const mySession = participants.find((p) => p.membership_id === myMemId);
  const myRaisedHand = handRaises.find(
    (h) => h.participant_membership_id === myMemId && h.status === "RAISED",
  );

  return (
    <AppShell surface="student">
      <PageHeader
        breadcrumbs={[
          { label: "Live Classrooms", href: "/student/live-classes" },
          { label: room.title },
        ]}
        title={room.title}
        description={`${room.subject_name} · ${room.batch_name} · Host: ${room.host_teacher_name}`}
        action={
          <div className="flex items-center gap-2">
            <StatusBadge label={room.status} />
            <StatusBadge label={bundle.livekit_mode} />
          </div>
        }
      />

      {error ? (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadRoom} />
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#166534]">
          {notice}
        </div>
      ) : null}

      {room.status === "ENDED" ? (
        <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#14171A]">Live Classroom Ended</h2>
          <p className="text-sm text-[#525866]">
            Final classroom attendance is verified and finalized by your teacher based on sustained presence (≥{" "}
            {room.min_attendance_duration_pct}% threshold).
          </p>
          {mySession ? (
            <div className="rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-4 text-xs space-y-1">
              <p className="font-mono text-[#14171A]">
                Recorded presence: {Math.floor(mySession.total_duration_seconds / 60)}m{" "}
                {mySession.total_duration_seconds % 60}s · Reconnects: {mySession.reconnect_count}
              </p>
            </div>
          ) : null}
          <Link
            href="/student/live-classes"
            className="inline-block rounded-lg border border-[#D8D7D1] px-3.5 py-2 text-xs font-medium text-[#14171A]"
          >
            ← Back to Live Classrooms
          </Link>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Student Stage / Pre-Join Check */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-5 space-y-4 lg:col-span-2 min-w-0">
            <div className="rounded-xl border border-slate-800 bg-[#14171A] shadow-sm p-5 text-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-[#717680]">
                    {joined ? "Connected to Classroom" : "Pre-Join Device & Security Check"}
                  </p>
                  <p className="mt-1 text-base font-semibold text-white">{room.title}</p>
                </div>
                {joined ? <StatusBadge label="CONNECTED" /> : <StatusBadge label="READY" />}
              </div>

              {grant ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-1.5 break-all font-mono text-emerald-300">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Opaque ID: {grant.participant_identity}
                  </span>
                  <span className="font-mono text-[#717680]">
                    Token valid until {new Date(grant.expires_at).toLocaleTimeString()}
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  Your enrollment and institute membership are verified server-side on every join. No personal email or phone number is placed inside your classroom token.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={!room.student_mic_allowed || Boolean(mySession?.is_audio_muted_by_host)}
                  onClick={() => setMicOn((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {micOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                  {!room.student_mic_allowed || mySession?.is_audio_muted_by_host
                    ? "Mic Controlled by Host"
                    : micOn
                      ? "Mic On"
                      : "Mic Off"}
                </button>
                <button
                  type="button"
                  disabled={!room.student_camera_allowed}
                  onClick={() => setCamOn((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {camOn ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
                  {!room.student_camera_allowed ? "Cam Controlled by Host" : camOn ? "Cam On" : "Cam Off"}
                </button>

                {!joined ? (
                  <button
                    type="button"
                    disabled={busy || room.status !== "LIVE"}
                    onClick={() => handleJoin(false)}
                    className="ml-auto rounded-lg bg-[#1B439B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15357A]"
                  >
                    {busy ? "Joining..." : "Join Live Class"}
                  </button>
                ) : (
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleJoin(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reconnect
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleLeave}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-800"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Leave
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Real LiveKit WebRTC Classroom Stream */}
            <LiveKitVideoStage
              wsUrl={grant?.ws_url || ""}
              token={joined ? grant?.token || null : null}
              livekitMode={bundle.livekit_mode}
              isHost={false}
              roomTitle={room.title}
              canPublishAudio={Boolean(room.student_mic_allowed && !mySession?.is_audio_muted_by_host)}
              canPublishVideo={Boolean(room.student_camera_allowed)}
              protectContent={true}
              watermarkLabel={me?.user.email ? `Tri-Edu · ${me.user.email}` : "Tri-Edu · Protected Classroom"}
            />

            {/* Raise Hand */}
            {room.status === "LIVE" ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
                <Hand className="h-4 w-4 text-[#1B439B]" />
                {myRaisedHand ? (
                  <>
                    <span className="text-xs font-medium text-[#14171A]">Your hand is raised.</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleHand(false)}
                      className="ml-auto rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs font-medium text-[#14171A]"
                    >
                      Lower Hand
                    </button>
                  </>
                ) : (
                  <>
                    <input
                      value={handNote}
                      onChange={(e) => setHandNote(e.target.value)}
                      placeholder="Optional short doubt topic before raising hand..."
                      className="flex-1 rounded-lg border border-[#D8D7D1] bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleHand(true)}
                      className="rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#15357A]"
                    >
                      Raise Hand
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </section>

          {/* Moderated Classroom Chat */}
          <section className="rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(20,23,26,0.03)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#1B439B]" />
                <h2 className="text-sm font-semibold text-[#14171A]">Classroom Chat</h2>
              </div>
              <StatusBadge label={room.chat_enabled ? "OPEN" : "PAUSED"} variant={room.chat_enabled ? "success" : "warning"} />
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-[#E6E5E0] bg-[#FBFAF8] p-3">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-[#717680]">No messages yet.</p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="rounded-lg border border-[#E6E5E0] bg-white p-2.5">
                    <p className="text-[11px] font-semibold text-[#14171A]">
                      {m.sender_display_name} <span className="font-normal text-[#717680]">({m.sender_role})</span>
                    </p>
                    <p className={`mt-0.5 text-xs ${m.is_deleted ? "italic text-[#9CA3AF]" : "text-[#374151]"}`}>
                      {m.body}
                    </p>
                  </div>
                ))
              )}
            </div>

            {room.status === "LIVE" ? (
              room.chat_enabled ? (
                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Ask a classroom question..."
                    className="flex-1 rounded-lg border border-[#D8D7D1] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy || !chatText.trim()}
                    className="rounded-lg bg-[#1B439B] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Send
                  </button>
                </form>
              ) : (
                <p className="text-xs text-[#92400E]">Chat is currently paused by the host teacher.</p>
              )
            ) : null}
          </section>
        </div>
      )}
    </AppShell>
  );
}
