import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileAttendanceHistory,
  MobileFeeLedgerPayload,
  MobileLiveJoinGrant,
  MobileLiveRoom,
  MobileResourceRow,
  MobileSessionRow,
} from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { LiveClassroomModal } from "../../src/components/LiveClassroomModal";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatFullDate,
  formatMoney,
  formatShortDate,
  formatShortTime,
} from "../../src/utils/formatters";

type SubView = "LIVE" | "COURSES" | "RECORDS";

export default function StudentClassesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const [tab, setTab] = useState<SubView>("LIVE");
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<MobileLiveRoom | null>(null);
  const [activeGrant, setActiveGrant] = useState<MobileLiveJoinGrant | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState("");
  const [liveError, setLiveError] = useState("");
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [resources, setResources] = useState<MobileResourceRow[]>([]);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [live, se, res, a, f] = await Promise.all([
        client.getLiveRooms().catch(() => ({ livekit_mode: "", rooms: [] as MobileLiveRoom[] })),
        client.getSessions().catch(() => [] as MobileSessionRow[]),
        client.getResources().catch(() => [] as MobileResourceRow[]),
        client.getMyAttendance().catch(() => null),
        client.getMyFees().catch(() => null),
      ]);
      setLiveRooms(live.rooms);
      setSessions(se);
      setResources(res);
      setAtt(a);
      setFees(f);
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleJoinLive = async (room: MobileLiveRoom) => {
    if (!client) return;
    setLiveError("");
    setLiveNotice("");
    setJoiningId(room.id);
    try {
      const grant = await client.requestLiveJoinToken(room.id, "android");
      await client.sendLivePresence(room.id, "JOINED");
      setActiveGrant(grant);
      setActiveRoom(room);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Could not join live classroom.");
    } finally {
      setJoiningId(null);
    }
  };

  const handleLeaveLive = async () => {
    const roomId = activeRoom?.id;
    setActiveRoom(null);
    setActiveGrant(null);
    if (client && roomId) {
      try {
        await client.sendLivePresence(roomId, "LEFT");
        setLiveNotice("Left live classroom. Attendance logged.");
      } catch {
        // ignore disconnect race
      }
    }
  };

  const courseCards = useMemo(() => {
    const map = new Map<
      string,
      { subject: string; batches: Set<string>; sessionsCount: number; notesCount: number; liveCount: number }
    >();
    const ensure = (subject: string) => {
      const key = subject || "General";
      if (!map.has(key)) {
        map.set(key, {
          subject: key,
          batches: new Set(),
          sessionsCount: 0,
          notesCount: 0,
          liveCount: 0,
        });
      }
      return map.get(key)!;
    };
    for (const s of sessions) {
      const entry = ensure(s.subject_name);
      entry.batches.add(s.batch_name);
      entry.sessionsCount += 1;
    }
    for (const r of resources) {
      ensure(r.subject_name).notesCount += 1;
    }
    for (const l of liveRooms) {
      const entry = ensure(l.subject_name);
      entry.batches.add(l.batch_name);
      entry.liveCount += 1;
    }
    return Array.from(map.values());
  }, [sessions, resources, liveRooms]);

  return (
    <MobileScreenShell
      title="Classes"
      subtitle="Live sessions, courses & attendance"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      <View style={styles.segmentWrap}>
        {(
          [
            { key: "LIVE", label: "Live" },
            { key: "COURSES", label: "Courses" },
            { key: "RECORDS", label: "Records" },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.segmentBtn, active ? styles.segmentBtnActive : null]}
            >
              <Text style={[styles.segmentText, active ? styles.segmentTextActive : null]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {liveNotice ? (
        <View style={styles.okBanner}>
          <Ionicons name="checkmark-circle" size={16} color={theme.success} />
          <Text style={styles.okBannerText}>{liveNotice}</Text>
        </View>
      ) : null}
      {liveError ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={16} color={theme.live} />
          <Text style={styles.errBannerText}>{liveError}</Text>
        </View>
      ) : null}

      {tab === "LIVE" ? (
        liveRooms.length === 0 ? (
          <MobileEmptyCard
            icon="videocam-outline"
            heading="No live classes right now"
            body="Scheduled online and hybrid classrooms for your batches appear here."
          />
        ) : (
          liveRooms.map((room) => {
            const isLive = room.status === "LIVE";
            return (
              <View key={room.id} style={[styles.card, isLive ? { borderColor: theme.liveBorder } : null]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.subjectText, isLive ? { color: theme.live } : null]}>
                    {room.subject_name}
                  </Text>
                  <MobileStatusPill
                    label={formatFriendlyStatus(room.status)}
                    tone={isLive ? "live" : room.status === "ENDED" ? "neutral" : "primary"}
                  />
                </View>

                <Text style={styles.cardTitle}>{room.title}</Text>
                <Text style={styles.cardMeta}>
                  {cleanDisplayName(room.host_teacher_name)} · {room.batch_name}
                </Text>
                <Text style={styles.cardSub}>
                  {formatShortDate(room.scheduled_start_at)}, {formatShortTime(room.scheduled_start_at)} ·{" "}
                  {formatFriendlyStatus(room.teaching_mode)}
                </Text>

                {isLive ? (
                  <View style={{ marginTop: 6 }}>
                    <MobileActionButton
                      label={joiningId === room.id ? "Connecting..." : "Join Live Classroom"}
                      variant="live"
                      icon="videocam"
                      disabled={joiningId === room.id}
                      onPress={() => handleJoinLive(room)}
                    />
                  </View>
                ) : (
                  <Text style={styles.waitingHint}>
                    {room.status === "SCHEDULED"
                      ? "Opens once your teacher starts the session."
                      : "This session has ended."}
                  </Text>
                )}
              </View>
            );
          })
        )
      ) : null}

      {tab === "COURSES" ? (
        courseCards.length === 0 ? (
          <MobileEmptyCard
            icon="school-outline"
            heading="No courses yet"
            body="Your enrolled batches and subjects will appear here."
          />
        ) : (
          <View style={styles.cardList}>
            {courseCards.map((c, idx) => (
              <TouchableOpacity
                key={c.subject}
                activeOpacity={0.72}
                onPress={() => router.push("/(student)/learn")}
                style={[styles.courseRow, idx > 0 ? styles.rowDivider : null]}
              >
                <View style={styles.courseIcon}>
                  <Ionicons name="book" size={18} color={theme.primary} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.cardTitle}>{c.subject}</Text>
                  {c.batches.size > 0 ? (
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {Array.from(c.batches).join(", ")}
                    </Text>
                  ) : null}
                  <Text style={styles.cardSub}>
                    {c.sessionsCount} classes · {c.notesCount} notes
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.inkMuted} />
              </TouchableOpacity>
            ))}
          </View>
        )
      ) : null}

      {tab === "RECORDS" ? (
        <>
          {fees?.summary ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Fee balance</Text>
              <View style={styles.feeStrip}>
                <View style={styles.feeCol}>
                  <Text style={styles.feeVal}>
                    {formatMoney(fees.summary.total_payable, fees.summary.currency)}
                  </Text>
                  <Text style={styles.feeLbl}>Payable</Text>
                </View>
                <View style={styles.feeDiv} />
                <View style={styles.feeCol}>
                  <Text style={[styles.feeVal, { color: theme.success }]}>
                    {formatMoney(fees.summary.total_paid, fees.summary.currency)}
                  </Text>
                  <Text style={styles.feeLbl}>Paid</Text>
                </View>
                <View style={styles.feeDiv} />
                <View style={styles.feeCol}>
                  <Text style={[styles.feeVal, { color: theme.warning }]}>
                    {formatMoney(fees.summary.outstanding_balance, fees.summary.currency)}
                  </Text>
                  <Text style={styles.feeLbl}>Due</Text>
                </View>
              </View>
            </View>
          ) : null}

          {att && att.records.length > 0 ? (
            <View style={styles.cardList}>
              {att.records.slice(0, 20).map((r, idx) => (
                <View key={r.id} style={[styles.attRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.cardTitle}>{r.subject_name}</Text>
                    <Text style={styles.cardSub}>
                      {formatFullDate(r.session_start_at)} · {r.batch_name}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={formatFriendlyStatus(r.status)}
                    tone={
                      r.status === "PRESENT"
                        ? "success"
                        : r.status === "ABSENT"
                          ? "live"
                          : r.status === "UNMARKED"
                            ? "neutral"
                            : "warning"
                    }
                  />
                </View>
              ))}
            </View>
          ) : (
            <MobileEmptyCard
              icon="calendar-outline"
              heading="No attendance records yet"
              body="Attendance appears here after classes are finalized."
            />
          )}
        </>
      ) : null}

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
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: theme.surfaceMuted,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 38,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: { backgroundColor: theme.surface },
  segmentText: { fontSize: 13.5, fontWeight: "600", color: theme.inkSecondary },
  segmentTextActive: { color: theme.ink, fontWeight: "700" },

  okBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.successSoft,
    borderRadius: 12,
    padding: 12,
  },
  okBannerText: { flex: 1, color: theme.success, fontSize: 13, fontWeight: "600" },
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.liveSoft,
    borderRadius: 12,
    padding: 12,
  },
  errBannerText: { flex: 1, color: theme.live, fontSize: 13, fontWeight: "600" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjectText: { fontSize: 12.5, fontWeight: "700", color: theme.primary },
  cardTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink, lineHeight: 21 },
  cardMeta: { fontSize: 13.5, color: theme.inkSecondary },
  cardSub: { fontSize: 12.5, color: theme.inkMuted },
  waitingHint: { fontSize: 12.5, color: theme.inkMuted, marginTop: 4 },

  cardList: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  courseRow: { flexDirection: "row", alignItems: "center", padding: 15, gap: 13 },
  courseIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  sectionTitle: { fontSize: 14, fontWeight: "700", color: theme.ink, marginBottom: 4 },
  feeStrip: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  feeCol: { flex: 1, alignItems: "center", gap: 3 },
  feeVal: { fontSize: 16, fontWeight: "800", color: theme.ink },
  feeLbl: { fontSize: 12, color: theme.inkMuted },
  feeDiv: { width: 1, height: 28, backgroundColor: theme.border },
  attRow: { flexDirection: "row", alignItems: "center", padding: 15, gap: 10 },
});
