import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileAttendanceHistory,
  MobileInboxPayload,
  MobileLiveRoom,
  MobileResourceRow,
  MobileSessionRow,
} from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default function StudentTodayScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [resources, setResources] = useState<MobileResourceRow[]>([]);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [qrToken, setQrToken] = useState("");
  const [qrFeedback, setQrFeedback] = useState("");
  const [qrError, setQrError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [se, at, live, res, inb] = await Promise.all([
        client.getSessions().catch(() => [] as MobileSessionRow[]),
        client.getMyAttendance().catch(() => null),
        client.getLiveRooms().catch(() => ({ livekit_mode: "", rooms: [] as MobileLiveRoom[] })),
        client.getResources().catch(() => [] as MobileResourceRow[]),
        client.getInbox().catch(() => null),
      ]);
      setSessions(se);
      setAtt(at);
      setLiveRooms(live.rooms);
      setResources(res);
      setInbox(inb);
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const liveNow = liveRooms.filter((r) => r.status === "LIVE");
  const attPct = att?.summary.attendance_percentage ?? null;
  const unreadCount = inbox?.unread_count ?? 0;

  return (
    <MobileScreenShell
      title={me?.user.full_name || "Home"}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu"}
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          onPress={() => router.push("/(student)/more")}
          hitSlop={8}
          style={styles.bellBtn}
        >
          <Ionicons name="notifications" size={19} color={theme.inkSecondary} />
          {unreadCount > 0 ? <View style={styles.bellDot} /> : null}
        </TouchableOpacity>
      }
    >
      {/* Active Live Class Banner (Only when a class is actually live) */}
      {liveNow.length > 0 ? (
        <View style={styles.liveCard}>
          <View style={styles.liveStrip} />
          <View style={styles.liveBody}>
            <View style={styles.liveTagRow}>
              <Ionicons name="radio" size={13} color={theme.live} />
              <Text style={styles.liveTagText}>LIVE NOW</Text>
              <Text style={styles.liveSubTag}>· {liveNow[0].subject_name}</Text>
            </View>
            <Text style={styles.liveTitle} numberOfLines={2}>
              {liveNow[0].title}
            </Text>
            <Text style={styles.liveMeta} numberOfLines={1}>
              {liveNow[0].host_teacher_name} · {liveNow[0].batch_name}
            </Text>
            <View style={styles.liveBtnWrap}>
              <MobileActionButton
                label="Join Classroom"
                variant="live"
                icon="videocam"
                compact
                onPress={() => router.push("/(student)/classes")}
              />
            </View>
          </View>
        </View>
      ) : null}

      {/* Clean Horizontal KPI Strip */}
      <View style={styles.metricStrip}>
        <View style={styles.metricCell}>
          <Text style={styles.metricValue}>{attPct !== null ? `${attPct}%` : "—"}</Text>
          <Text style={styles.metricLabel}>Attendance</Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metricCell}>
          <Text style={styles.metricValue}>{liveRooms.length}</Text>
          <Text style={styles.metricLabel}>Live Rooms</Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metricCell}>
          <Text style={styles.metricValue}>{resources.length}</Text>
          <Text style={styles.metricLabel}>Study Notes</Text>
        </View>
      </View>

      {/* Compact Quick Shortcuts (Solid Vector Icons) */}
      <View style={styles.shortcutRow}>
        <TouchableOpacity
          style={styles.shortcutItem}
          activeOpacity={0.75}
          onPress={() => router.push("/(student)/classes")}
        >
          <View style={styles.shortcutIcon}>
            <Ionicons name="videocam" size={18} color={theme.primary} />
          </View>
          <Text style={styles.shortcutLabel}>Live Classes</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shortcutItem}
          activeOpacity={0.75}
          onPress={() => router.push("/(student)/learn")}
        >
          <View style={styles.shortcutIcon}>
            <Ionicons name="book" size={18} color={theme.primary} />
          </View>
          <Text style={styles.shortcutLabel}>Study Notes</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.shortcutItem}
          activeOpacity={0.75}
          onPress={() => router.push("/(student)/results")}
        >
          <View style={styles.shortcutIcon}>
            <Ionicons name="stats-chart" size={18} color={theme.primary} />
          </View>
          <Text style={styles.shortcutLabel}>Results</Text>
        </TouchableOpacity>
      </View>

      {/* Schedule Section (Flat Grouped Rows) */}
      <MobileSectionHeader
        title="Schedule"
        count={sessions.length}
        actionLabel="See all"
        onAction={() => router.push("/(student)/classes")}
      />

      {sessions.length === 0 ? (
        <MobileEmptyCard
          icon="calendar"
          gateLabel="Timetable"
          heading="No classes scheduled"
          body="Your upcoming physical, online, and hybrid classes appear here once published."
        />
      ) : (
        <View style={styles.listGroup}>
          {sessions.slice(0, 5).map((s, idx) => (
            <View key={s.id} style={[styles.scheduleRow, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.timeCol}>
                <Text style={styles.timeMain}>{formatTimeShort(s.scheduled_start_at)}</Text>
                <Text style={styles.timeDate}>{formatDateShort(s.scheduled_start_at)}</Text>
              </View>
              <View style={styles.scheduleInfo}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {s.subject_name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {s.teacher_name} · {s.classroom_name || s.teaching_mode}
                </Text>
              </View>
              <MobileStatusPill
                label={s.status}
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

      {/* Attendance Progress Bar */}
      {att ? (
        <View style={styles.compactCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>Attendance Overview</Text>
            <Text style={styles.attPct}>
              {attPct !== null ? `${attPct}%` : "No classes finalized"}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, attPct ?? 0))}%`,
                  backgroundColor: (attPct ?? 100) >= 75 ? theme.success : theme.warning,
                },
              ]}
            />
          </View>
          <View style={styles.attMetaRow}>
            <Text style={styles.attMetaText}>Present {att.summary.present}</Text>
            <Text style={styles.attMetaText}>Late {att.summary.late}</Text>
            <Text style={styles.attMetaText}>Absent {att.summary.absent}</Text>
          </View>
        </View>
      ) : null}

      {/* Compact Inline Classroom Check-In */}
      <View style={styles.compactCard}>
        <View style={styles.qrHeader}>
          <Ionicons name="qr-code" size={16} color={theme.primary} />
          <Text style={styles.cardHeading}>Class Check-In Code</Text>
        </View>
        <View style={styles.qrRow}>
          <TextInput
            value={qrToken}
            onChangeText={setQrToken}
            placeholder="Enter classroom code"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="none"
            style={styles.qrInput}
          />
          <TouchableOpacity
            onPress={handleQrSubmit}
            disabled={!qrToken.trim()}
            style={[styles.qrSubmit, !qrToken.trim() ? { opacity: 0.45 } : null]}
          >
            <Text style={styles.qrSubmitText}>Submit</Text>
          </TouchableOpacity>
        </View>
        {qrFeedback ? <Text style={styles.okText}>{qrFeedback}</Text> : null}
        {qrError ? <Text style={styles.errText}>{qrError}</Text> : null}
      </View>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellDot: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.live,
  },

  liveCard: {
    flexDirection: "row",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.liveBorder,
    borderRadius: 12,
    overflow: "hidden",
  },
  liveStrip: { width: 4, backgroundColor: theme.live },
  liveBody: { flex: 1, padding: 13, gap: 4 },
  liveTagRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  liveTagText: { fontSize: 10.5, fontWeight: "800", color: theme.live, letterSpacing: 0.6 },
  liveSubTag: { fontSize: 11.5, fontWeight: "600", color: theme.inkSecondary },
  liveTitle: { fontSize: 15, fontWeight: "700", color: theme.ink, marginTop: 1 },
  liveMeta: { fontSize: 12.5, color: theme.inkSecondary },
  liveBtnWrap: { marginTop: 8, alignSelf: "flex-start" },

  metricStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 13,
  },
  metricCell: { flex: 1, alignItems: "center", gap: 2 },
  metricValue: { fontSize: 18, fontWeight: "800", color: theme.ink },
  metricLabel: { fontSize: 11, fontWeight: "500", color: theme.inkMuted },
  metricDivider: { width: 1, height: 26, backgroundColor: theme.border },

  shortcutRow: { flexDirection: "row", gap: 10 },
  shortcutItem: {
    flex: 1,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 6,
  },
  shortcutIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  shortcutLabel: { fontSize: 11.5, fontWeight: "600", color: theme.ink },

  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  scheduleRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 12,
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  timeCol: { width: 58 },
  timeMain: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  timeDate: { fontSize: 11, color: theme.inkMuted, marginTop: 1 },
  scheduleInfo: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: "600", color: theme.ink },
  rowSub: { fontSize: 12, color: theme.inkSecondary },

  compactCard: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 9,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardHeading: { fontSize: 13.5, fontWeight: "700", color: theme.ink },
  attPct: { fontSize: 13.5, fontWeight: "700", color: theme.primary },
  progressTrack: {
    height: 6,
    backgroundColor: theme.surfaceMuted,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 4 },
  attMetaRow: { flexDirection: "row", gap: 14 },
  attMetaText: { fontSize: 11.5, color: theme.inkSecondary, fontWeight: "500" },

  qrHeader: { flexDirection: "row", alignItems: "center", gap: 7 },
  qrRow: { flexDirection: "row", gap: 8 },
  qrInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.bg,
    borderRadius: 9,
    paddingHorizontal: 11,
    fontSize: 13.5,
    color: theme.ink,
  },
  qrSubmit: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  qrSubmitText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  okText: { fontSize: 12, color: theme.success, fontWeight: "500" },
  errText: { fontSize: 12, color: theme.live, fontWeight: "500" },
});
