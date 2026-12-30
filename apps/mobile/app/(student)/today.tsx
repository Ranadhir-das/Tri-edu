import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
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

function greetingPrefix(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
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
      setQrFeedback("Check-in evidence recorded. Final attendance requires teacher verification.");
      await load();
    } catch (err) {
      setQrError(err instanceof Error ? err.message : "Check-in rejected.");
    }
  };

  const firstName = (me?.user.full_name || "Student").split(" ")[0];
  const liveNow = liveRooms.filter((r) => r.status === "LIVE");
  const nextScheduledLive = liveRooms.find((r) => r.status === "SCHEDULED");
  const attPct = att?.summary.attendance_percentage ?? null;

  return (
    <MobileScreenShell
      title={`${greetingPrefix()}, ${firstName}`}
      subtitle="Your classes, live sessions, study materials, and attendance at a glance."
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {/* Hero Study Summary Banner */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroKicker}>STUDENT DESK</Text>
            <Text style={styles.heroTitle}>{me?.user.full_name || "Student"}</Text>
          </View>
          {inbox && inbox.unread_count > 0 ? (
            <TouchableOpacity
              onPress={() => router.push("/(student)/more")}
              style={styles.unreadPill}
            >
              <Text style={styles.unreadText}>{inbox.unread_count} new notice(s)</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.heroStats}>
          <View style={styles.heroStatCell}>
            <Text style={styles.heroStatValue}>{attPct !== null ? `${attPct}%` : "—"}</Text>
            <Text style={styles.heroStatLabel}>Attendance</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatCell}>
            <Text style={styles.heroStatValue}>{liveRooms.length}</Text>
            <Text style={styles.heroStatLabel}>Live Classes</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatCell}>
            <Text style={styles.heroStatValue}>{resources.length}</Text>
            <Text style={styles.heroStatLabel}>Study Notes</Text>
          </View>
        </View>
      </View>

      {/* Active Live Classroom Spotlight */}
      {liveNow.length > 0 ? (
        <View style={styles.liveSpotlight}>
          <View style={styles.liveBadgeRow}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>LIVE CLASSROOM IN PROGRESS</Text>
          </View>
          <Text style={styles.liveTitle}>{liveNow[0].title}</Text>
          <Text style={styles.liveMeta}>
            {liveNow[0].subject_name} · Host: {liveNow[0].host_teacher_name} · {liveNow[0].batch_name}
          </Text>
          <MobileActionButton
            label="Join Live Classroom Now →"
            variant="terracotta"
            onPress={() => router.push("/(student)/classes")}
          />
        </View>
      ) : nextScheduledLive ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.kickerPine}>NEXT LIVE CLASS</Text>
            <MobileStatusPill label="SCHEDULED" tone="pine" />
          </View>
          <Text style={styles.cardTitle}>{nextScheduledLive.title}</Text>
          <Text style={styles.cardSub}>
            {nextScheduledLive.subject_name} · {nextScheduledLive.host_teacher_name} ·{" "}
            {new Date(nextScheduledLive.scheduled_start_at).toLocaleString()}
          </Text>
          <MobileActionButton
            label="Open Live Classrooms"
            variant="secondary"
            compact
            onPress={() => router.push("/(student)/classes")}
          />
        </View>
      ) : null}

      {/* Quick Study Navigation Tiles */}
      <View style={styles.quickGrid}>
        <TouchableOpacity
          style={styles.quickTile}
          activeOpacity={0.8}
          onPress={() => router.push("/(student)/classes")}
        >
          <Text style={styles.quickGlyph}>▶</Text>
          <Text style={styles.quickLabel}>Live &amp; Courses</Text>
          <Text style={styles.quickHint}>{liveRooms.length} classroom(s)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickTile}
          activeOpacity={0.8}
          onPress={() => router.push("/(student)/learn")}
        >
          <Text style={styles.quickGlyph}>◈</Text>
          <Text style={styles.quickLabel}>Notes &amp; Exams</Text>
          <Text style={styles.quickHint}>{resources.length} resource(s)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.quickTile}
          activeOpacity={0.8}
          onPress={() => router.push("/(student)/results")}
        >
          <Text style={styles.quickGlyph}>★</Text>
          <Text style={styles.quickLabel}>My Results</Text>
          <Text style={styles.quickHint}>Marks &amp; feedback</Text>
        </TouchableOpacity>
      </View>

      {/* Attendance Progress Bar */}
      {att ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Attendance Standing</Text>
            <Text style={styles.attPctText}>
              {attPct !== null ? `${attPct}%` : "No finalized classes"}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, attPct ?? 0))}%`,
                  backgroundColor: (attPct ?? 100) >= 75 ? theme.pine : theme.terracotta,
                },
              ]}
            />
          </View>
          <View style={styles.attLegend}>
            <Text style={styles.legendText}>Present: {att.summary.present}</Text>
            <Text style={styles.legendText}>Late: {att.summary.late}</Text>
            <Text style={styles.legendText}>Absent: {att.summary.absent}</Text>
            <Text style={styles.legendText}>Excused: {att.summary.excused}</Text>
          </View>
        </View>
      ) : null}

      {/* Upcoming Class Schedule */}
      <MobileSectionHeader
        title="Upcoming Timetable"
        count={sessions.length}
        actionLabel="All Classes"
        onAction={() => router.push("/(student)/classes")}
      />

      {sessions.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Timetable"
          heading="No upcoming classes scheduled"
          body="Enrolled physical, online, and hybrid classes appear here once your institute publishes a batch schedule."
        />
      ) : (
        sessions.slice(0, 5).map((s) => (
          <View key={s.id} style={styles.sessionCard}>
            <View style={styles.sessionAccent} />
            <View style={styles.sessionBody}>
              <View style={styles.rowBetween}>
                <Text style={styles.sessionSubject} numberOfLines={1}>
                  {s.subject_name}
                </Text>
                <MobileStatusPill
                  label={s.status}
                  tone={s.status === "STARTED" ? "terracotta" : s.status === "COMPLETED" ? "pine" : "neutral"}
                />
              </View>
              <Text style={styles.sessionMeta}>
                {s.batch_name} · {s.teacher_name}
              </Text>
              <Text style={styles.sessionTime}>
                {new Date(s.scheduled_start_at).toLocaleString()} · {s.classroom_name || s.teaching_mode}
              </Text>
            </View>
          </View>
        ))
      )}

      {/* Classroom QR Check-In */}
      <View style={styles.card}>
        <Text style={styles.kickerPine}>PHYSICAL CLASS CHECK-IN</Text>
        <Text style={styles.cardTitle}>Rotating Classroom QR Token</Text>
        <Text style={styles.cardSub}>
          Enter the short-lived token displayed in class to log check-in evidence for teacher verification.
        </Text>
        <TextInput
          value={qrToken}
          onChangeText={setQrToken}
          placeholder="Paste rotating QR token..."
          placeholderTextColor={theme.inkMuted}
          autoCapitalize="none"
          style={styles.input}
        />
        <MobileActionButton
          label="Submit Check-In Evidence"
          compact
          onPress={handleQrSubmit}
          disabled={!qrToken.trim()}
        />
        {qrFeedback ? <Text style={styles.okText}>{qrFeedback}</Text> : null}
        {qrError ? <Text style={styles.errText}>{qrError}</Text> : null}
      </View>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: theme.pine,
    borderRadius: 18,
    padding: 18,
    gap: 16,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  heroKicker: {
    fontSize: 10,
    fontWeight: "700",
    color: "#B7DFC9",
    letterSpacing: 1.4,
  },
  heroTitle: { fontSize: 19, fontWeight: "800", color: "#FFFFFF", marginTop: 2 },
  unreadPill: {
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  unreadText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  heroStats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.16)",
    borderRadius: 12,
    paddingVertical: 12,
  },
  heroStatCell: { flex: 1, alignItems: "center", gap: 2 },
  heroStatValue: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  heroStatLabel: { color: "#C8E4D5", fontSize: 11, fontWeight: "600" },
  heroStatDivider: { width: 1, height: 28, backgroundColor: "rgba(255,255,255,0.18)" },

  liveSpotlight: {
    backgroundColor: theme.terracottaSoft,
    borderWidth: 1.5,
    borderColor: theme.terracottaBorder,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  liveBadgeRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  liveDot: { width: 8, height: 8, borderRadius: 99, backgroundColor: theme.terracotta },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: theme.terracotta,
    letterSpacing: 0.9,
  },
  liveTitle: { fontSize: 16.5, fontWeight: "800", color: theme.ink },
  liveMeta: { fontSize: 13, color: theme.inkSecondary, marginBottom: 4 },

  quickGrid: { flexDirection: "row", gap: 10 },
  quickTile: {
    flex: 1,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 4,
    elevation: 1,
  },
  quickGlyph: { fontSize: 18, color: theme.pine },
  quickLabel: { fontSize: 12.5, fontWeight: "700", color: theme.ink, textAlign: "center" },
  quickHint: { fontSize: 10.5, color: theme.inkMuted, textAlign: "center" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 15,
    padding: 16,
    gap: 9,
    elevation: 1,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  kickerPine: { fontSize: 10.5, fontWeight: "800", color: theme.pine, letterSpacing: 1.1 },
  cardTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  cardSub: { fontSize: 13, color: theme.inkSecondary, lineHeight: 19 },
  attPctText: { fontSize: 15, fontWeight: "800", color: theme.pine },
  progressTrack: {
    height: 9,
    backgroundColor: theme.linen,
    borderRadius: 999,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 999 },
  attLegend: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  legendText: { fontSize: 12, color: theme.inkSecondary, fontWeight: "500" },

  sessionCard: {
    flexDirection: "row",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    overflow: "hidden",
    elevation: 1,
  },
  sessionAccent: { width: 5, backgroundColor: theme.pine },
  sessionBody: { flex: 1, padding: 14, gap: 4 },
  sessionSubject: { fontSize: 15, fontWeight: "700", color: theme.ink, flex: 1 },
  sessionMeta: { fontSize: 12.5, color: theme.inkSecondary, fontWeight: "500" },
  sessionTime: { fontSize: 12, color: theme.inkMuted },

  input: {
    borderWidth: 1,
    borderColor: theme.borderStrong,
    backgroundColor: theme.surfaceSubtle,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: theme.ink,
  },
  okText: { fontSize: 12.5, color: theme.success, fontWeight: "600" },
  errText: { fontSize: 12.5, color: theme.danger, fontWeight: "600" },
});
