import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileLiveRoom, MobileRegisterPayload, MobileSessionRow } from "../../src/api/client";
import { sharedAttendanceDraftStore } from "../../src/offline/attendanceDraftStore";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherClassesScreen() {
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [liveMode, setLiveMode] = useState("");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [register, setRegister] = useState<MobileRegisterPayload | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [pendingSync, setPendingSync] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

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
            setStatusMsg(`Draft sync conflict: ${localDraft.conflictMessage || "Register updated elsewhere."}`);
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

  useEffect(() => {
    if (!client) return;
    void client
      .getSessions()
      .then((rows) => {
        setSessions(rows);
        if (rows[0]) void openRegister(rows[0].id);
      })
      .catch(() => setSessions([]));
    void client
      .getLiveRooms()
      .then((res) => {
        setLiveRooms(res.rooms);
        setLiveMode(res.livekit_mode);
      })
      .catch(() => setLiveRooms([]));
  }, [client, openRegister]);

  const handleLiveHostAction = async (roomId: string, action: "start" | "end" | "reconcile") => {
    if (!client) return;
    try {
      if (action === "start") {
        await client.startLiveRoom(roomId);
        setStatusMsg("Live classroom started for enrolled students.");
      } else if (action === "end") {
        await client.endLiveRoom(roomId);
        setStatusMsg("Live classroom ended. Reconcile presence into draft register.");
      } else {
        await client.reconcileLiveAttendanceToDraft(roomId);
        setStatusMsg("Online participation synced to DRAFT register. Review & finalize below.");
      }
      const fresh = await client.getLiveRooms();
      setLiveRooms(fresh.rooms);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Live classroom action failed.");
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
      setStatusMsg(`Draft synced to server (v${res.payload.register.version}).`);
    } else if (res.conflict) {
      setStatusMsg(`Conflict detected: ${res.message}`);
    } else {
      setStatusMsg("Saved locally (Pending Sync). Finalization requires online connection.");
    }
  };

  const handleFinalize = async () => {
    if (!client || !activeSessionId) return;
    try {
      await handleSaveDraft();
      const fin = await client.finalizeRegister(activeSessionId);
      setRegister(fin);
      setStatusMsg("Register finalized.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Finalization failed.");
    }
  };

  return (
    <MobileScreenShell
      title="Classes & Attendance"
      subtitle="Draft sync with optimistic concurrency (online finalization required)"
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {statusMsg ? (
        <Text style={{ fontSize: 13, color: colors.teal700, fontWeight: "500" }}>{statusMsg}</Text>
      ) : null}
      {pendingSync ? (
        <Text style={{ fontSize: 12, color: "#92400E", fontWeight: "600" }}>
          Pending Sync — Local account-scoped draft stored safely
        </Text>
      ) : null}

      {liveRooms.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "600", color: colors.textPrimary }}>
            Live Interactive Classrooms ({liveRooms.length})
          </Text>
          {liveMode ? (
            <Text style={{ fontSize: 11, color: colors.textSecondary }}>
              Transport Mode: {liveMode}
            </Text>
          ) : null}
          {liveRooms.slice(0, 3).map((room) => (
            <View
              key={room.id}
              style={{
                borderTopWidth: 1,
                borderTopColor: "#E2E8F0",
                paddingTop: 8,
                gap: 6,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textPrimary }}>
                {room.title} [{room.status}]
              </Text>
              <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                {room.subject_name} · {room.batch_name} · ≥ {room.min_attendance_duration_pct}% presence
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {room.status === "SCHEDULED" ? (
                  <MobileActionButton
                    label="Start Live"
                    onPress={() => handleLiveHostAction(room.id, "start")}
                  />
                ) : null}
                {room.status === "LIVE" ? (
                  <MobileActionButton
                    label="End Live"
                    onPress={() => handleLiveHostAction(room.id, "end")}
                  />
                ) : null}
                {room.status === "ENDED" ? (
                  <MobileActionButton
                    label="Sync Attendance to Draft"
                    onPress={() => handleLiveHostAction(room.id, "reconcile")}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {sessions.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Teacher Classes"
          heading="No assigned sessions"
          body="Assigned class sessions and attendance registers will appear here."
        />
      ) : (
        <>
          {register ? (
            <View
              style={{
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.borderDefault,
                borderRadius: 8,
                padding: 14,
                gap: 10,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: colors.textPrimary }}>
                Register ({register.register.status} · v{register.register.version})
              </Text>
              {register.records.map((rec) => (
                <View
                  key={rec.id}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingVertical: 6,
                    borderBottomWidth: 1,
                    borderBottomColor: "#E2E8F0",
                  }}
                >
                  <View>
                    <Text style={{ fontSize: 14, fontWeight: "500", color: colors.textPrimary }}>
                      {rec.student_name}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                      {rec.admission_number} {rec.qr_checked_in ? "· QR Evidence" : ""}
                    </Text>
                  </View>
                  {register.register.status === "DRAFT" ? (
                    <MobileActionButton
                      label={marks[rec.enrollment] || rec.status}
                      onPress={() => cycleMark(rec.enrollment)}
                    />
                  ) : (
                    <Text style={{ fontSize: 12, fontWeight: "600", color: colors.textPrimary }}>{rec.status}</Text>
                  )}
                </View>
              ))}
              {register.register.status === "DRAFT" ? (
                <View style={{ gap: 8 }}>
                  <MobileActionButton label="Save Draft" onPress={handleSaveDraft} />
                  <MobileActionButton label="Finalize Attendance Register" onPress={handleFinalize} />
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      )}
    </MobileScreenShell>
  );
}
