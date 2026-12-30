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
        setLiveNotice("Left live classroom. Attendance duration logged.");
      } catch {
        // ignore disconnect race
      }
    }
  };

  const courseCards = useMemo(() => {
    const map = new Map<
      string,
      { subject: string; batches: Set<string>; teachers: Set<string>; sessionsCount: number; notesCount: number; liveCount: number }
    >();
    const ensure = (subject: string) => {
      const key = subject || "General";
      if (!map.has(key)) {
        map.set(key, {
          subject: key,
          batches: new Set(),
          teachers: new Set(),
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
      entry.teachers.add(s.teacher_name);
      entry.sessionsCount += 1;
    }
    for (const r of resources) {
      ensure(r.subject_name).notesCount += 1;
    }
    for (const l of liveRooms) {
      const entry = ensure(l.subject_name);
      entry.batches.add(l.batch_name);
      entry.teachers.add(l.host_teacher_name);
      entry.liveCount += 1;
    }
    return Array.from(map.values());
  }, [sessions, resources, liveRooms]);

  return (
    <MobileScreenShell
      title="Classes"
      subtitle="Live sessions, courses, attendance & fees"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {/* Clean Tab Strip */}
      <View style={styles.tabStrip}>
        {(
          [
            { key: "LIVE", label: `Live (${liveRooms.length})` },
            { key: "COURSES", label: `Courses (${courseCards.length})` },
            { key: "RECORDS", label: "Attendance & Fees" },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tabBtn, active ? styles.tabBtnActive : null]}
            >
              <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {liveNotice ? (
        <View style={styles.okBanner}>
          <Ionicons name="checkmark-circle" size={15} color={theme.success} />
          <Text style={styles.okBannerText}>{liveNotice}</Text>
        </View>
      ) : null}
      {liveError ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={15} color={theme.live} />
          <Text style={styles.errBannerText}>{liveError}</Text>
        </View>
      ) : null}

      {/* TAB 1: LIVE CLASSROOMS */}
      {tab === "LIVE" ? (
        liveRooms.length === 0 ? (
          <MobileEmptyCard
            icon="videocam"
            gateLabel="Live Classes"
            heading="No live classes scheduled"
            body="Scheduled online and hybrid classrooms for your batches appear here."
          />
        ) : (
          liveRooms.map((room) => {
            const isLive = room.status === "LIVE";
            return (
              <View key={room.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={styles.subjectRow}>
                    <Ionicons
                      name={isLive ? "radio" : "videocam"}
                      size={14}
                      color={isLive ? theme.live : theme.primary}
                    />
                    <Text style={[styles.subjectText, isLive ? { color: theme.live } : null]}>
                      {room.subject_name}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={room.status}
                    tone={isLive ? "live" : room.status === "ENDED" ? "neutral" : "primary"}
                  />
                </View>

                <Text style={styles.cardTitle}>{room.title}</Text>
                <Text style={styles.cardMeta}>
                  {room.host_teacher_name} · {room.batch_name}
                </Text>
                <Text style={styles.cardSub}>
                  {new Date(room.scheduled_start_at).toLocaleString([], {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {room.teaching_mode}
                </Text>

                {isLive ? (
                  <View style={styles.joinRow}>
                    <MobileActionButton
                      label={joiningId === room.id ? "Joining..." : "Join Live Classroom"}
                      variant="live"
                      icon="videocam"
                      compact
                      disabled={joiningId === room.id}
                      onPress={() => handleJoinLive(room)}
                    />
                  </View>
                ) : (
                  <Text style={styles.waitingHint}>
                    {room.status === "SCHEDULED"
                      ? "Opens once your teacher starts the live classroom."
                      : "Session completed."}
                  </Text>
                )}
              </View>
            );
          })
        )
      ) : null}

      {/* TAB 2: COURSES */}
      {tab === "COURSES" ? (
        courseCards.length === 0 ? (
          <MobileEmptyCard
            icon="school"
            gateLabel="Courses"
            heading="No courses enrolled"
            body="Your enrolled batches and subjects will appear here."
          />
        ) : (
          <View style={styles.listGroup}>
            {courseCards.map((c, idx) => (
              <TouchableOpacity
                key={c.subject}
                activeOpacity={0.75}
                onPress={() => router.push("/(student)/learn")}
                style={[styles.courseRow, idx > 0 ? styles.rowDivider : null]}
              >
                <View style={styles.courseIcon}>
                  <Ionicons name="book" size={17} color={theme.primary} />
                </View>
                <View style={styles.courseBody}>
                  <Text style={styles.cardTitle}>{c.subject}</Text>
                  {c.batches.size > 0 ? (
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {Array.from(c.batches).join(", ")}
                    </Text>
                  ) : null}
                  <Text style={styles.cardSub}>
                    {c.sessionsCount} classes · {c.notesCount} notes · {c.liveCount} live
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
              </TouchableOpacity>
            ))}
          </View>
        )
      ) : null}

      {/* TAB 3: ATTENDANCE & FEES */}
      {tab === "RECORDS" ? (
        <>
          {fees?.summary ? (
            <View style={styles.card}>
              <Text style={styles.sectionKicker}>Fee Summary</Text>
              <View style={styles.feeStrip}>
                <View style={styles.feeCol}>
                  <Text style={styles.feeVal}>{fees.summary.total_payable}</Text>
                  <Text style={styles.feeLbl}>Payable ({fees.summary.currency})</Text>
                </View>
                <View style={styles.feeDiv} />
                <View style={styles.feeCol}>
                  <Text style={[styles.feeVal, { color: theme.success }]}>
                    {fees.summary.total_paid}
                  </Text>
                  <Text style={styles.feeLbl}>Paid</Text>
                </View>
                <View style={styles.feeDiv} />
                <View style={styles.feeCol}>
                  <Text style={[styles.feeVal, { color: theme.warning }]}>
                    {fees.summary.outstanding_balance}
                  </Text>
                  <Text style={styles.feeLbl}>Due</Text>
                </View>
              </View>

              {fees.payments.length > 0 ? (
                <View style={styles.receiptWrap}>
                  {fees.payments.slice(0, 5).map((p, idx) => (
                    <View
                      key={p.id}
                      style={[styles.receiptRow, idx > 0 ? styles.rowDivider : null]}
                    >
                      <View>
                        <Text style={styles.receiptNo}>{p.receipt_number || "Receipt"}</Text>
                        <Text style={styles.cardSub}>{p.payment_date}</Text>
                      </View>
                      <Text style={styles.receiptAmt}>
                        {p.currency} {p.amount}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {att && att.records.length > 0 ? (
            <View style={styles.listGroup}>
              {att.records.slice(0, 12).map((r, idx) => (
                <View key={r.id} style={[styles.attRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.attSubj}>{r.subject_name}</Text>
                    <Text style={styles.cardSub}>
                      {new Date(r.session_start_at).toLocaleDateString()} · {r.batch_name}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={r.status}
                    tone={
                      r.status === "PRESENT"
                        ? "success"
                        : r.status === "ABSENT"
                          ? "live"
                          : "warning"
                    }
                  />
                </View>
              ))}
            </View>
          ) : (
            <MobileEmptyCard
              icon="calendar"
              gateLabel="Attendance"
              heading="No attendance records yet"
              body="Verified attendance history appears here after classes are finalized."
            />
          )}
        </>
      ) : null}

      {/* FULL-SCREEN IN-APP LIVEKIT WEBRTC CLASSROOM */}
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
  tabStrip: {
    flexDirection: "row",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    height: 34,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: { backgroundColor: theme.primarySoft },
  tabLabel: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  tabLabelActive: { color: theme.primary, fontWeight: "700" },

  okBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 10,
  },
  okBannerText: { flex: 1, color: theme.success, fontSize: 12, fontWeight: "500" },
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.liveSoft,
    borderWidth: 1,
    borderColor: theme.liveBorder,
    borderRadius: 10,
    padding: 10,
  },
  errBannerText: { flex: 1, color: theme.live, fontSize: 12, fontWeight: "500" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjectRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  subjectText: { fontSize: 12, fontWeight: "700", color: theme.primary },
  cardTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  cardMeta: { fontSize: 12.5, color: theme.inkSecondary },
  cardSub: { fontSize: 11.5, color: theme.inkMuted },
  waitingHint: { fontSize: 12, color: theme.inkMuted, marginTop: 2 },
  joinRow: { marginTop: 6, alignSelf: "flex-start" },

  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  courseRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 11,
  },
  courseIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  courseBody: { flex: 1, gap: 2 },

  sectionKicker: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  feeStrip: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  feeCol: { flex: 1, alignItems: "center", gap: 2 },
  feeVal: { fontSize: 15, fontWeight: "800", color: theme.ink },
  feeLbl: { fontSize: 10.5, color: theme.inkMuted },
  feeDiv: { width: 1, height: 24, backgroundColor: theme.border },
  receiptWrap: { borderTopWidth: 1, borderTopColor: theme.borderLight, marginTop: 4 },
  receiptRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
  },
  receiptNo: { fontSize: 13, fontWeight: "600", color: theme.ink },
  receiptAmt: { fontSize: 13, fontWeight: "700", color: theme.ink },

  attRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  attSubj: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
});
