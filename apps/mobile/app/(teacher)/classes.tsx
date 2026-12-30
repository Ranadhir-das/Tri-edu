import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileLiveJoinGrant,
  MobileLiveRoom,
  MobileRegisterPayload,
  MobileSessionRow,
} from "../../src/api/client";
import { sharedAttendanceDraftStore } from "../../src/offline/attendanceDraftStore";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { LiveClassroomModal } from "../../src/components/LiveClassroomModal";

export default function TeacherClassesScreen() {
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<MobileLiveRoom | null>(null);
  const [activeGrant, setActiveGrant] = useState<MobileLiveJoinGrant | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [register, setRegister] = useState<MobileRegisterPayload | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [pendingSync, setPendingSync] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const openRegister = useCallback(
    async (sessionId: string) => {
      if (!client || !me?.active_membership) return;
      setActiveSessionId(sessionId);
      setStatusMsg("");
      try {
        const reg = await client.getSessionRegister(sessionId);
        setRegister(reg);
        const map: Record<string, string> = {};
        for (const r of reg.records) map[r.enrollment] = r.status;
        const localDraft = await sharedAttendanceDraftStore.readLocalDraft(
          me.user.id,
          me.active_membership.institute_id,
          sessionId,
        );
        if (localDraft) {
          for (const e of localDraft.entries) map[e.enrollment_id] = e.status;
          setPendingSync(true);
          if (localDraft.syncState === "CONFLICT") {
            setStatusMsg(`Conflict: ${localDraft.conflictMessage || "Register updated elsewhere."}`);
          }
        } else {
          setPendingSync(false);
        }
        setMarks(map);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : "Could not load register.");
      }
    },
    [client, me],
  );

  const loadAll = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [rows, live] = await Promise.all([
        client.getSessions().catch(() => [] as MobileSessionRow[]),
        client.getLiveRooms().catch(() => ({ livekit_mode: "", rooms: [] as MobileLiveRoom[] })),
      ]);
      setSessions(rows);
      setLiveRooms(live.rooms);
      if (rows[0]) await openRegister(rows[0].id);
    } finally {
      setRefreshing(false);
    }
  }, [client, openRegister]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleLiveHostAction = async (room: MobileLiveRoom, action: "start" | "host" | "end" | "reconcile") => {
    if (!client) return;
    try {
      if (action === "start") {
        const updated = await client.startLiveRoom(room.id);
        setStatusMsg("Live classroom started.");
        const grant = await client.requestLiveJoinToken(updated.id, "android");
        await client.sendLivePresence(updated.id, "JOINED");
        setActiveGrant(grant);
        setActiveRoom(updated);
      } else if (action === "host") {
        const grant = await client.requestLiveJoinToken(room.id, "android");
        await client.sendLivePresence(room.id, "JOINED");
        setActiveGrant(grant);
        setActiveRoom(room);
      } else if (action === "end") {
        await client.endLiveRoom(room.id);
        setStatusMsg("Live classroom ended. Sync attendance to register below.");
      } else {
        await client.reconcileLiveAttendanceToDraft(room.id);
        setStatusMsg("Online attendance synced to draft register.");
      }
      const fresh = await client.getLiveRooms();
      setLiveRooms(fresh.rooms);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Live classroom action failed.");
    }
  };

  const handleLeaveHostStudio = async () => {
    const roomId = activeRoom?.id;
    setActiveRoom(null);
    setActiveGrant(null);
    if (client && roomId) {
      await client.sendLivePresence(roomId, "LEFT").catch(() => undefined);
    }
  };

  const cycleMark = (enrollmentId: string) => {
    const order = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
    const cur = marks[enrollmentId] || "UNMARKED";
    const next = order[(order.indexOf(cur) + 1) % order.length];
    setMarks((prev) => ({ ...prev, [enrollmentId]: next }));
  };

  const handleSaveDraft = async () => {
    if (!client || !me?.active_membership || !register || !activeSessionId) return;
    const entries = register.records.map((r) => ({
      enrollment_id: r.enrollment,
      status: marks[r.enrollment] || r.status,
    }));
    await sharedAttendanceDraftStore.saveLocalDraft({
      accountId: me.user.id,
      instituteId: me.active_membership.institute_id,
      sessionId: activeSessionId,
      expectedVersion: register.register.version,
      entries,
    });
    setPendingSync(true);
    const res = await sharedAttendanceDraftStore.syncPendingDraft(
      client,
      me.user.id,
      me.active_membership.institute_id,
      activeSessionId,
    );
    if (res.synced && res.payload) {
      setRegister(res.payload);
      setPendingSync(false);
      setStatusMsg(`Draft saved (v${res.payload.register.version}).`);
    } else if (res.conflict) {
      setStatusMsg(`Conflict: ${res.message}`);
    } else {
      setStatusMsg("Saved locally. Connect online to finalize.");
    }
  };

  const handleFinalize = async () => {
    if (!client || !activeSessionId) return;
    try {
      await handleSaveDraft();
      const fin = await client.finalizeRegister(activeSessionId);
      setRegister(fin);
      setStatusMsg("Attendance register finalized.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Finalization failed.");
    }
  };

  return (
    <MobileScreenShell
      title="Classes"
      subtitle="Live classrooms & attendance register"
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={loadAll}
      refreshing={refreshing}
    >
      {statusMsg ? (
        <View style={styles.infoBanner}>
          <Ionicons name="checkmark-circle" size={15} color={theme.primary} />
          <Text style={styles.infoText}>{statusMsg}</Text>
        </View>
      ) : null}

      {pendingSync ? (
        <View style={styles.warnBanner}>
          <Ionicons name="cloud-offline" size={15} color={theme.warning} />
          <Text style={styles.warnText}>Offline draft saved locally — pending sync</Text>
        </View>
      ) : null}

      {liveRooms.length > 0 ? (
        <>
          <MobileSectionHeader title="Live Classrooms" count={liveRooms.length} />
          {liveRooms.slice(0, 4).map((room) => (
            <View key={room.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.subjTag}>{room.subject_name}</Text>
                <MobileStatusPill
                  label={room.status}
                  tone={room.status === "LIVE" ? "live" : room.status === "ENDED" ? "neutral" : "primary"}
                />
              </View>
              <Text style={styles.cardTitle}>{room.title}</Text>
              <Text style={styles.meta}>
                {room.batch_name} · {room.teaching_mode}
              </Text>
              <View style={styles.btnRow}>
                {room.status === "SCHEDULED" ? (
                  <MobileActionButton
                    label="Start & Host Live"
                    icon="videocam"
                    compact
                    onPress={() => handleLiveHostAction(room, "start")}
                  />
                ) : null}
                {room.status === "LIVE" ? (
                  <>
                    <MobileActionButton
                      label="Open Host Studio"
                      variant="live"
                      icon="videocam"
                      compact
                      onPress={() => handleLiveHostAction(room, "host")}
                    />
                    <MobileActionButton
                      label="End Live"
                      variant="secondary"
                      icon="stop-circle"
                      compact
                      onPress={() => handleLiveHostAction(room, "end")}
                    />
                  </>
                ) : null}
                {room.status === "ENDED" ? (
                  <MobileActionButton
                    label="Sync Attendance to Draft"
                    variant="secondary"
                    icon="sync"
                    compact
                    onPress={() => handleLiveHostAction(room, "reconcile")}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </>
      ) : null}

      <MobileSectionHeader title="Attendance Register" />
      {sessions.length === 0 ? (
        <MobileEmptyCard
          icon="clipboard"
          gateLabel="Attendance"
          heading="No assigned sessions"
          body="Assigned class attendance registers appear here."
        />
      ) : register ? (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Class Register</Text>
            <MobileStatusPill
              label={`${register.register.status} · v${register.register.version}`}
              tone={register.register.status === "FINALIZED" ? "success" : "primary"}
            />
          </View>
          <View style={styles.regList}>
            {register.records.map((rec, idx) => {
              const st = marks[rec.enrollment] || rec.status;
              return (
                <View key={rec.id} style={[styles.regRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.studentName}>{rec.student_name}</Text>
                    <Text style={styles.meta}>
                      {rec.admission_number}
                      {rec.qr_checked_in ? " · QR Checked In" : ""}
                    </Text>
                  </View>
                  {register.register.status === "DRAFT" ? (
                    <TouchableOpacity
                      onPress={() => cycleMark(rec.enrollment)}
                      style={[
                        styles.markChip,
                        st === "PRESENT"
                          ? { backgroundColor: theme.successSoft }
                          : st === "ABSENT"
                            ? { backgroundColor: theme.liveSoft }
                            : { backgroundColor: theme.surfaceMuted },
                      ]}
                    >
                      <Text
                        style={[
                          styles.markText,
                          st === "PRESENT"
                            ? { color: theme.success }
                            : st === "ABSENT"
                              ? { color: theme.live }
                              : { color: theme.inkSecondary },
                        ]}
                      >
                        {st}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <MobileStatusPill label={rec.status} tone={rec.status === "PRESENT" ? "success" : "neutral"} />
                  )}
                </View>
              );
            })}
          </View>
          {register.register.status === "DRAFT" ? (
            <View style={styles.btnRow}>
              <View style={{ flex: 1 }}>
                <MobileActionButton label="Save Draft" variant="secondary" compact onPress={handleSaveDraft} />
              </View>
              <View style={{ flex: 1 }}>
                <MobileActionButton label="Finalize" icon="checkmark-done" compact onPress={handleFinalize} />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <LiveClassroomModal
        visible={Boolean(activeRoom && activeGrant)}
        room={activeRoom}
        grant={activeGrant}
        isHost
        client={client}
        onLeave={handleLeaveHostStudio}
      />
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.primarySoft,
    borderWidth: 1,
    borderColor: theme.primaryBorder,
    borderRadius: 10,
    padding: 10,
  },
  infoText: { flex: 1, fontSize: 12, color: theme.primary, fontWeight: "500" },
  warnBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.warningSoft,
    borderWidth: 1,
    borderColor: theme.warningBorder,
    borderRadius: 10,
    padding: 10,
  },
  warnText: { flex: 1, fontSize: 12, color: theme.warning, fontWeight: "600" },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjTag: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  cardTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
  btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  regList: { borderTopWidth: 1, borderTopColor: theme.borderLight, marginTop: 2 },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  regRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, gap: 8 },
  studentName: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  markChip: { borderRadius: 7, paddingHorizontal: 10, paddingVertical: 6 },
  markText: { fontSize: 11, fontWeight: "700" },
});
