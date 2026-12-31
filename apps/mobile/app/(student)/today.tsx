import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useAppUpdate } from "../../src/updates/AppUpdateContext";
import {
  MobileAcademicProgress,
  MobileAttendanceHistory,
  MobileInboxPayload,
  MobileLiveJoinGrant,
  MobileLiveRoom,
  MobileResourceRow,
  MobileSessionRow,
} from "../../src/api/client";
import {
  MobileActionButton,
  MobileDetailSheet,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { LiveClassroomModal } from "../../src/components/LiveClassroomModal";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatShortDate,
  formatShortTime,
  getFirstName,
  getTimeGreeting,
} from "../../src/utils/formatters";

export default function StudentTodayScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { updateAvailable, latestRelease, openUpdateModal } = useAppUpdate();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [resources, setResources] = useState<MobileResourceRow[]>([]);
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);

  // Direct in-app Live Classroom join from Home
  const [activeRoom, setActiveRoom] = useState<MobileLiveRoom | null>(null);
  const [activeGrant, setActiveGrant] = useState<MobileLiveJoinGrant | null>(null);
  const [joiningLive, setJoiningLive] = useState(false);
  const [liveError, setLiveError] = useState("");

  // Interactive Check-In bottom sheet
  const [qrOpen, setQrOpen] = useState(false);
  const [qrToken, setQrToken] = useState("");
  const [qrFeedback, setQrFeedback] = useState("");
  const [qrError, setQrError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [se, at, live, res, inb, prog] = await Promise.all([
        client.getSessions().catch(() => [] as MobileSessionRow[]),
        client.getMyAttendance().catch(() => null),
        client.getLiveRooms().catch(() => ({ livekit_mode: "", rooms: [] as MobileLiveRoom[] })),
        client.getResources().catch(() => [] as MobileResourceRow[]),
        client.getInbox().catch(() => null),
        client.getMyProgress().catch(() => null),
      ]);
      setSessions(se);
      setAtt(at);
      setLiveRooms(live.rooms);
      setResources(res);
      setInbox(inb);
      setProgress(prog);
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleJoinLiveNow = async (room: MobileLiveRoom) => {
    if (!client || joiningLive) return;
    setLiveError("");
    setJoiningLive(true);
    try {
      const grant = await client.requestLiveJoinToken(room.id, "android");
      await client.sendLivePresence(room.id, "JOINED");
      setActiveGrant(grant);
      setActiveRoom(room);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Unable to join live class right now.");
    } finally {
      setJoiningLive(false);
    }
  };

  const handleLeaveLive = async () => {
    const rid = activeRoom?.id;
    setActiveRoom(null);
    setActiveGrant(null);
    if (client && rid) {
      await client.sendLivePresence(rid, "LEFT").catch(() => undefined);
    }
  };

  const handleQrSubmit = async () => {
    if (!client || !qrToken.trim()) return;
    setQrFeedback("");
    setQrError("");
    try {
      await client.submitQrCheckIn(qrToken.trim());
      setQrToken("");
      setQrFeedback("Check-in recorded. Waiting for teacher verification.");
      await load();
    } catch (err) {
      setQrError(err instanceof Error ? err.message : "Invalid or expired code.");
    }
  };

  const liveNow = liveRooms.find((r) => r.status === "LIVE") || null;
  const attPct = att?.summary.attendance_percentage ?? null;
  const unreadCount = inbox?.unread_count ?? 0;

  return (
    <MobileScreenShell
      title={`${getTimeGreeting()}, ${getFirstName(me?.user.full_name, "Student")}`}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu"}
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Notifications"
          onPress={() => router.push("/(student)/more")}
          style={styles.bellBtn}
        >
          <Ionicons name="notifications-outline" size={20} color={theme.ink} />
          {unreadCount > 0 ? <View style={styles.bellDot} /> : null}
        </TouchableOpacity>
      }
    >
      {updateAvailable && latestRelease ? (
        <TouchableOpacity activeOpacity={0.82} onPress={openUpdateModal} style={styles.updateBar}>
          <Ionicons name="cloud-download" size={18} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.updateTitle}>Update v{latestRelease.latest_version} available</Text>
            <Text style={styles.updateSub}>Tap to install directly inside the app</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.primary} />
        </TouchableOpacity>
      ) : null}

      {/* Direct-Join Active Live Class Card */}
      {liveNow ? (
        <View style={styles.liveCard}>
          <View style={styles.liveTop}>
            <View style={styles.livePill}>
              <View style={styles.livePulse} />
              <Text style={styles.livePillText}>Live now · {liveNow.subject_name}</Text>
            </View>
          </View>
          <Text style={styles.liveTitle}>{liveNow.title}</Text>
          <Text style={styles.liveMeta}>
            {cleanDisplayName(liveNow.host_teacher_name)} · {liveNow.batch_name}
          </Text>
          {liveError ? <Text style={styles.errText}>{liveError}</Text> : null}
          <MobileActionButton
            label={joiningLive ? "Connecting..." : "Join Live Class"}
            variant="live"
            icon="videocam"
            disabled={joiningLive}
            onPress={() => handleJoinLiveNow(liveNow)}
          />
        </View>
      ) : null}

      {/* Clean 3-Card Tappable Glance Row */}
      <View style={styles.glanceRow}>
        <TouchableOpacity
          activeOpacity={0.75}
          style={styles.glanceCard}
          onPress={() => router.push("/(student)/classes")}
        >
          <Text style={[styles.glanceVal, { color: theme.primary }]}>
            {attPct !== null ? `${attPct}%` : "—"}
          </Text>
          <Text style={styles.glanceLbl}>Attendance</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          style={styles.glanceCard}
          onPress={() => router.push("/(student)/learn")}
        >
          <Text style={styles.glanceVal}>{resources.length}</Text>
          <Text style={styles.glanceLbl}>Study notes</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.75}
          style={styles.glanceCard}
          onPress={() => router.push("/(student)/results")}
        >
          <Text style={[styles.glanceVal, { color: theme.success }]}>
            {progress?.average_percentage ? `${progress.average_percentage}%` : "—"}
          </Text>
          <Text style={styles.glanceLbl}>Exam avg</Text>
        </TouchableOpacity>
      </View>

      {/* Upcoming Schedule */}
      <MobileSectionHeader
        title="Schedule"
        count={sessions.length}
        actionLabel="All classes"
        onAction={() => router.push("/(student)/classes")}
      />

      {sessions.length === 0 ? (
        <MobileEmptyCard
          icon="calendar-outline"
          heading="No classes scheduled"
          body="Upcoming classes for your batch will appear here."
        />
      ) : (
        <View style={styles.cardList}>
          {sessions.slice(0, 3).map((s, idx) => (
            <View key={s.id} style={[styles.scheduleRow, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.timeBox}>
                <Text style={styles.timeMain}>{formatShortTime(s.scheduled_start_at)}</Text>
                <Text style={styles.timeDate}>{formatShortDate(s.scheduled_start_at)}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {s.subject_name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {cleanDisplayName(s.teacher_name)} · {s.classroom_name || formatFriendlyStatus(s.teaching_mode)}
                </Text>
              </View>
              <MobileStatusPill
                label={formatFriendlyStatus(s.status)}
                tone={
                  s.status === "STARTED"
                    ? "live"
                    : s.status === "COMPLETED"
                      ? "success"
                      : "neutral"
                }
              />
            </View>
          ))}
        </View>
      )}

      {/* Calm Interactive Check-In Launcher Row */}
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => {
          setQrError("");
          setQrFeedback("");
          setQrOpen(true);
        }}
        style={styles.checkinRow}
      >
        <View style={styles.checkinIcon}>
          <Ionicons name="qr-code-outline" size={20} color={theme.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.rowTitle}>Classroom check-in</Text>
          <Text style={styles.rowSub}>Enter your teacher&apos;s attendance code</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.inkMuted} />
      </TouchableOpacity>

      {/* Check-In Sheet */}
      <MobileDetailSheet
        visible={qrOpen}
        title="Classroom check-in"
        subtitle="Enter the code shown by your teacher"
        onClose={() => setQrOpen(false)}
      >
        <TextInput
          value={qrToken}
          onChangeText={setQrToken}
          placeholder="Paste or type check-in code"
          placeholderTextColor="#9CA3AF"
          autoCapitalize="none"
          style={styles.qrInput}
        />
        {qrFeedback ? <Text style={styles.okText}>{qrFeedback}</Text> : null}
        {qrError ? <Text style={styles.errText}>{qrError}</Text> : null}
        <MobileActionButton
          label="Submit Check-In"
          icon="checkmark-circle"
          disabled={!qrToken.trim()}
          onPress={handleQrSubmit}
        />
      </MobileDetailSheet>

      {/* In-App Live Classroom Modal */}
      <LiveClassroomModal
        visible={Boolean(activeRoom && activeGrant)}
        room={activeRoom}
        grant={activeGrant}
        isHost={false}
        client={client}
        onLeave={handleLeaveLive}
      />
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  bellDot: {
    position: "absolute",
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.live,
  },
  updateBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.primarySoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  updateTitle: { fontSize: 14, fontWeight: "700", color: theme.primary },
  updateSub: { fontSize: 12.5, color: theme.inkSecondary, marginTop: 1 },
  liveCard: {
    backgroundColor: theme.surface,
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.liveBorder,
  },
  liveTop: { flexDirection: "row", alignItems: "center" },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.liveSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  livePulse: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.live },
  livePillText: { fontSize: 12, fontWeight: "700", color: theme.live },
  liveTitle: { fontSize: 17.5, fontWeight: "800", color: theme.ink, lineHeight: 23 },
  liveMeta: { fontSize: 13.5, color: theme.inkSecondary, marginBottom: 4 },
  glanceRow: { flexDirection: "row", gap: 10 },
  glanceCard: {
    flex: 1,
    backgroundColor: theme.surface,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: theme.border,
  },
  glanceVal: { fontSize: 20, fontWeight: "800", color: theme.ink },
  glanceLbl: { fontSize: 12, color: theme.inkSecondary, fontWeight: "500" },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  scheduleRow: { flexDirection: "row", alignItems: "center", padding: 15, gap: 12 },
  timeBox: {
    width: 66,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: theme.bg,
    alignItems: "center",
  },
  timeMain: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  timeDate: { fontSize: 11.5, color: theme.inkMuted, marginTop: 1 },
  rowTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  rowSub: { fontSize: 13, color: theme.inkSecondary },
  checkinRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: theme.border,
  },
  checkinIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  qrInput: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg,
    paddingHorizontal: 14,
    fontSize: 15,
    color: theme.ink,
  },
  okText: { fontSize: 13.5, color: theme.success, fontWeight: "600" },
  errText: { fontSize: 13.5, color: theme.live, fontWeight: "600" },
});
