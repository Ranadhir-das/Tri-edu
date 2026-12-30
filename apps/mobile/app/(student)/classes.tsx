import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth, WEB_APP_ORIGIN } from "../../src/auth/AuthContext";
import {
  MobileAttendanceHistory,
  MobileFeeLedgerPayload,
  MobileLiveChatMessage,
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

type SubView = "LIVE" | "COURSES" | "RECORDS";

export default function StudentClassesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const [tab, setTab] = useState<SubView>("LIVE");
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [liveMode, setLiveMode] = useState("");
  const [activeGrant, setActiveGrant] = useState<MobileLiveJoinGrant | null>(null);
  const [chatMessages, setChatMessages] = useState<MobileLiveChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [handRaised, setHandRaised] = useState(false);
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
      setLiveMode(live.livekit_mode);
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

  const refreshLiveChat = useCallback(
    async (roomId: string) => {
      if (!client) return;
      try {
        const detail = await client.getLiveRoomDetail(roomId);
        setChatMessages(detail.chat_messages || []);
      } catch {
        // ignore transient refresh failure
      }
    },
    [client],
  );

  const handleJoinLive = async (roomId: string) => {
    if (!client) return;
    setLiveError("");
    setLiveNotice("");
    try {
      const grant = await client.requestLiveJoinToken(roomId, "android");
      await client.sendLivePresence(roomId, "JOINED");
      setActiveGrant(grant);
      setHandRaised(false);
      await refreshLiveChat(roomId);
      setLiveNotice(`Connected to live room (${grant.livekit_mode}) as ${grant.participant_identity}.`);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Could not join live classroom.");
    }
  };

  const handleToggleHand = async (roomId: string) => {
    if (!client) return;
    const next = !handRaised;
    try {
      await client.toggleLiveHandRaise(roomId, next, next ? "Question from student app" : "");
      setHandRaised(next);
      setLiveNotice(next ? "Hand raised for teacher review." : "Hand lowered.");
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Could not update hand state.");
    }
  };

  const handleSendChat = async (roomId: string) => {
    if (!client || !chatDraft.trim()) return;
    try {
      await client.sendLiveChatMessage(roomId, chatDraft.trim());
      setChatDraft("");
      await refreshLiveChat(roomId);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Could not send message.");
    }
  };

  const handleLeaveLive = async (roomId: string) => {
    if (!client) return;
    try {
      await client.sendLivePresence(roomId, "LEFT");
      setActiveGrant(null);
      setChatMessages([]);
      setHandRaised(false);
      setLiveNotice("Left live classroom cleanly. Participation duration logged.");
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : "Could not leave cleanly.");
    }
  };

  const openWebRtcStage = async (roomId: string) => {
    const url = `${WEB_APP_ORIGIN}/student/live-classes/${roomId}`;
    try {
      await Linking.openURL(url);
    } catch {
      setLiveError(`Open ${url} in your browser to stream live video/audio.`);
    }
  };

  // Derive enrolled courses/subjects cleanly from live backend data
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
      title="Live Classes & Courses"
      subtitle="Join interactive classrooms, explore enrolled subjects, and review attendance & fees."
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {/* Clean Segmented Switch */}
      <View style={styles.segmentBar}>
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
          <Text style={styles.okBannerText}>{liveNotice}</Text>
        </View>
      ) : null}
      {liveError ? (
        <View style={styles.errBanner}>
          <Text style={styles.errBannerText}>{liveError}</Text>
        </View>
      ) : null}

      {/* TAB 1: LIVE CLASSROOMS */}
      {tab === "LIVE" ? (
        <>
          {liveMode ? (
            <View style={styles.transportBar}>
              <View style={styles.transportDot} />
              <Text style={styles.transportText}>
                Classroom Engine: {liveMode === "LIVEKIT_SERVER" ? "LiveKit WebRTC SFU Ready" : liveMode}
              </Text>
            </View>
          ) : null}

          {liveRooms.length === 0 ? (
            <MobileEmptyCard
              gateLabel="Live Classrooms"
              heading="No live classes scheduled right now"
              body="Online and hybrid classrooms for your enrolled batches will appear here as soon as your teacher schedules them."
            />
          ) : (
            liveRooms.map((room) => {
              const isJoined = activeGrant?.room_id === room.id;
              return (
                <View
                  key={room.id}
                  style={[styles.card, room.status === "LIVE" ? styles.cardLiveHighlight : null]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.subjectKicker}>{room.subject_name.toUpperCase()}</Text>
                    <MobileStatusPill
                      label={room.status}
                      tone={room.status === "LIVE" ? "terracotta" : room.status === "ENDED" ? "neutral" : "pine"}
                    />
                  </View>

                  <Text style={styles.cardTitle}>{room.title}</Text>
                  <Text style={styles.cardMeta}>
                    Host: {room.host_teacher_name} · {room.batch_name} · {room.teaching_mode}
                  </Text>
                  <Text style={styles.cardSubMeta}>
                    {new Date(room.scheduled_start_at).toLocaleString()} · ≥ {room.min_attendance_duration_pct}% stay
                    for attendance credit
                  </Text>

                  {room.status === "LIVE" ? (
                    isJoined ? (
                      <View style={styles.liveConsole}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.consoleBadge}>CONNECTED · {activeGrant.participant_identity}</Text>
                          <TouchableOpacity onPress={() => refreshLiveChat(room.id)}>
                            <Text style={styles.refreshLink}>Refresh Chat</Text>
                          </TouchableOpacity>
                        </View>

                        <MobileActionButton
                          label="Open Full HD Video & Audio Stream ↗"
                          variant="terracotta"
                          onPress={() => openWebRtcStage(room.id)}
                        />

                        <View style={styles.btnRow}>
                          <View style={{ flex: 1 }}>
                            <MobileActionButton
                              label={handRaised ? "Lower Hand" : "Raise Hand ✋"}
                              variant="secondary"
                              compact
                              onPress={() => handleToggleHand(room.id)}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <MobileActionButton
                              label="Leave Class"
                              variant="danger"
                              compact
                              onPress={() => handleLeaveLive(room.id)}
                            />
                          </View>
                        </View>

                        {/* Live Moderated Classroom Chat */}
                        {room.chat_enabled ? (
                          <View style={styles.chatBox}>
                            <Text style={styles.chatHeader}>Classroom Q&amp;A Chat</Text>
                            {chatMessages.length === 0 ? (
                              <Text style={styles.chatEmpty}>No messages yet. Ask your teacher a question below.</Text>
                            ) : (
                              chatMessages.slice(-6).map((m) => (
                                <View key={m.id} style={styles.chatMsg}>
                                  <Text style={styles.chatSender}>{m.sender_name}</Text>
                                  <Text style={styles.chatBody}>
                                    {m.is_deleted ? "[Removed by moderator]" : m.body}
                                  </Text>
                                </View>
                              ))
                            )}
                            <View style={styles.chatInputRow}>
                              <TextInput
                                value={chatDraft}
                                onChangeText={setChatDraft}
                                placeholder="Ask a doubt in class..."
                                placeholderTextColor={theme.inkMuted}
                                style={styles.chatInput}
                              />
                              <TouchableOpacity
                                onPress={() => handleSendChat(room.id)}
                                style={styles.chatSendBtn}
                              >
                                <Text style={styles.chatSendText}>Send</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.btnRow}>
                        <View style={{ flex: 1 }}>
                          <MobileActionButton
                            label="Join Live Classroom"
                            onPress={() => handleJoinLive(room.id)}
                          />
                        </View>
                      </View>
                    )
                  ) : (
                    <Text style={styles.waitingHint}>
                      {room.status === "SCHEDULED"
                        ? "Join opens automatically once your teacher starts the live classroom."
                        : "This live session has ended."}
                    </Text>
                  )}
                </View>
              );
            })
          )}
        </>
      ) : null}

      {/* TAB 2: COURSES & SUBJECTS */}
      {tab === "COURSES" ? (
        courseCards.length === 0 ? (
          <MobileEmptyCard
            gateLabel="Enrolled Courses"
            heading="No active courses yet"
            body="Once your institute enrolls you into a batch and publishes sessions or study materials, your subjects appear here."
          />
        ) : (
          courseCards.map((c) => (
            <View key={c.subject} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{c.subject}</Text>
                <MobileStatusPill label={`${c.notesCount} Notes`} tone="pine" />
              </View>
              {c.batches.size > 0 ? (
                <Text style={styles.cardMeta}>Batch: {Array.from(c.batches).join(", ")}</Text>
              ) : null}
              {c.teachers.size > 0 ? (
                <Text style={styles.cardSubMeta}>Faculty: {Array.from(c.teachers).join(", ")}</Text>
              ) : null}
              <View style={styles.courseMetrics}>
                <Text style={styles.courseMetricText}>{c.sessionsCount} scheduled session(s)</Text>
                <Text style={styles.courseMetricText}>·</Text>
                <Text style={styles.courseMetricText}>{c.liveCount} live room(s)</Text>
              </View>
              <MobileActionButton
                label="Browse Subject Study Materials →"
                variant="secondary"
                compact
                onPress={() => router.push("/(student)/learn")}
              />
            </View>
          ))
        )
      ) : null}

      {/* TAB 3: ATTENDANCE & FEES */}
      {tab === "RECORDS" ? (
        <>
          {fees?.summary ? (
            <View style={styles.card}>
              <Text style={styles.subjectKicker}>MANUAL FEE LEDGER</Text>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Outstanding Balance</Text>
                <Text style={styles.feeHighlight}>
                  {fees.summary.currency} {fees.summary.outstanding_balance}
                </Text>
              </View>
              <Text style={styles.cardMeta}>
                Paid {fees.summary.currency} {fees.summary.total_paid} of {fees.summary.currency}{" "}
                {fees.summary.total_payable}
              </Text>
              {fees.payments.length > 0 ? (
                <View style={styles.receiptList}>
                  {fees.payments.slice(0, 5).map((p) => (
                    <View key={p.id} style={styles.receiptRow}>
                      <Text style={styles.receiptId}>{p.receipt_number || "Receipt"}</Text>
                      <Text style={styles.receiptAmt}>
                        {p.currency} {p.amount} · {p.payment_date}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {att && att.records.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.subjectKicker}>CLASSROOM ATTENDANCE LOG</Text>
              {att.records.slice(0, 12).map((r) => (
                <View key={r.id} style={styles.attRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.attSubject}>{r.subject_name}</Text>
                    <Text style={styles.cardSubMeta}>
                      {new Date(r.session_start_at).toLocaleDateString()} · {r.batch_name}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={r.status}
                    tone={
                      r.status === "PRESENT"
                        ? "pine"
                        : r.status === "ABSENT"
                          ? "danger"
                          : "terracotta"
                    }
                  />
                </View>
              ))}
            </View>
          ) : (
            <MobileEmptyCard
              gateLabel="Attendance"
              heading="No finalized attendance records yet"
              body="Verified classroom and live attendance logs appear here after teacher approval."
            />
          )}
        </>
      ) : null}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  segmentBar: {
    flexDirection: "row",
    backgroundColor: theme.linen,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: { backgroundColor: theme.pine },
  segmentText: { fontSize: 12, fontWeight: "700", color: theme.inkSecondary },
  segmentTextActive: { color: "#FFFFFF" },

  transportBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.pineSoft,
    borderWidth: 1,
    borderColor: theme.pineBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  transportDot: { width: 8, height: 8, borderRadius: 99, backgroundColor: theme.pine },
  transportText: { fontSize: 12, fontWeight: "700", color: theme.pine },

  okBanner: {
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 11,
  },
  okBannerText: { color: theme.success, fontSize: 12.5, fontWeight: "600" },
  errBanner: {
    backgroundColor: theme.dangerSoft,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    borderRadius: 10,
    padding: 11,
  },
  errBannerText: { color: theme.danger, fontSize: 12.5, fontWeight: "600" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 15,
    padding: 16,
    gap: 8,
    elevation: 1,
  },
  cardLiveHighlight: {
    borderColor: theme.terracottaBorder,
    borderWidth: 1.5,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  subjectKicker: { fontSize: 10.5, fontWeight: "800", color: theme.pine, letterSpacing: 1 },
  cardTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink },
  cardMeta: { fontSize: 13, color: theme.inkSecondary, fontWeight: "500" },
  cardSubMeta: { fontSize: 12, color: theme.inkMuted },
  waitingHint: { fontSize: 12, color: theme.inkMuted, fontStyle: "italic", marginTop: 2 },

  liveConsole: {
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    gap: 10,
  },
  consoleBadge: { fontSize: 11, fontWeight: "700", color: theme.pine },
  refreshLink: { fontSize: 11.5, fontWeight: "700", color: theme.terracotta },
  btnRow: { flexDirection: "row", gap: 8 },

  chatBox: {
    backgroundColor: theme.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  chatHeader: { fontSize: 12, fontWeight: "700", color: theme.ink },
  chatEmpty: { fontSize: 12, color: theme.inkMuted },
  chatMsg: {
    backgroundColor: theme.surface,
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 2,
  },
  chatSender: { fontSize: 11, fontWeight: "700", color: theme.pine },
  chatBody: { fontSize: 12.5, color: theme.ink },
  chatInputRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  chatInput: {
    flex: 1,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.ink,
  },
  chatSendBtn: {
    backgroundColor: theme.pine,
    borderRadius: 9,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  chatSendText: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },

  courseMetrics: { flexDirection: "row", gap: 8, alignItems: "center" },
  courseMetricText: { fontSize: 12, color: theme.inkSecondary, fontWeight: "600" },

  feeHighlight: { fontSize: 17, fontWeight: "800", color: theme.terracotta },
  receiptList: {
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingTop: 8,
    gap: 6,
  },
  receiptRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  receiptId: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  receiptAmt: { fontSize: 12, color: theme.inkSecondary },

  attRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.linen,
    gap: 8,
  },
  attSubject: { fontSize: 13.5, fontWeight: "700", color: theme.ink },
});
