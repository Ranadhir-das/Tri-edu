import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileAttendanceHistory,
  MobileFeeLedgerPayload,
  MobileLiveJoinGrant,
  MobileLiveRoom,
} from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function StudentClassesScreen() {
  const { me, client } = useMobileAuth();
  const [liveRooms, setLiveRooms] = useState<MobileLiveRoom[]>([]);
  const [liveMode, setLiveMode] = useState("");
  const [activeGrant, setActiveGrant] = useState<MobileLiveJoinGrant | null>(null);
  const [liveNotice, setLiveNotice] = useState("");
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);

  useEffect(() => {
    if (!client) return;
    void Promise.all([
      client.getLiveRooms().catch(() => ({ livekit_mode: "", rooms: [] as MobileLiveRoom[] })),
      client.getMyAttendance().catch(() => null),
      client.getMyFees().catch(() => null),
    ]).then(([live, a, f]) => {
      setLiveRooms(live.rooms);
      setLiveMode(live.livekit_mode);
      setAtt(a);
      setFees(f);
    });
  }, [client]);

  const handleJoinLive = async (roomId: string) => {
    if (!client) return;
    try {
      const grant = await client.requestLiveJoinToken(roomId, "android");
      await client.sendLivePresence(roomId, "JOINED");
      setActiveGrant(grant);
      setLiveNotice(`Joined with short-lived opaque identity ${grant.participant_identity}.`);
    } catch (err) {
      setLiveNotice(err instanceof Error ? err.message : "Could not join live classroom.");
    }
  };

  const handleRaiseHand = async (roomId: string) => {
    if (!client) return;
    try {
      await client.toggleLiveHandRaise(roomId, true, "Question from mobile student");
      setLiveNotice("Hand raised in live classroom.");
    } catch (err) {
      setLiveNotice(err instanceof Error ? err.message : "Could not raise hand.");
    }
  };

  const handleLeaveLive = async (roomId: string) => {
    if (!client) return;
    try {
      await client.sendLivePresence(roomId, "LEFT");
      setActiveGrant(null);
      setLiveNotice("Left live classroom; participation interval recorded.");
    } catch (err) {
      setLiveNotice(err instanceof Error ? err.message : "Could not leave cleanly.");
    }
  };

  return (
    <MobileScreenShell
      title="Live Classes, Attendance & Fees"
      subtitle="Join live batch classrooms, review verified attendance & fee receipts"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {liveNotice ? (
        <Text style={{ fontSize: 12, fontWeight: "600", color: colors.teal700 }}>{liveNotice}</Text>
      ) : null}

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
          Live Classrooms ({liveRooms.length})
        </Text>
        {liveMode ? (
          <Text style={{ fontSize: 11, color: colors.textSecondary }}>
            Transport: {liveMode}
          </Text>
        ) : null}
        {liveRooms.length === 0 ? (
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            No live ONLINE/HYBRID classrooms scheduled for your enrolled batches right now.
          </Text>
        ) : (
          liveRooms.map((room) => {
            const isJoinedHere = activeGrant?.room_id === room.id;
            return (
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
                  {room.subject_name} · Host: {room.host_teacher_name} · ≥{" "}
                  {room.min_attendance_duration_pct}% presence
                </Text>
                {room.status === "LIVE" ? (
                  isJoinedHere ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      <MobileActionButton
                        label="Raise Hand"
                        onPress={() => handleRaiseHand(room.id)}
                      />
                      <MobileActionButton
                        label="Leave Class"
                        onPress={() => handleLeaveLive(room.id)}
                      />
                    </View>
                  ) : (
                    <MobileActionButton
                      label="Join Live Classroom"
                      onPress={() => handleJoinLive(room.id)}
                    />
                  )
                ) : (
                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                    {room.status === "SCHEDULED"
                      ? "Opens once teacher starts the live classroom."
                      : "Session completed."}
                  </Text>
                )}
              </View>
            );
          })
        )}
      </View>

      {fees?.summary ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            My Fee Balance (Manual Ledger)
          </Text>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.textPrimary }}>
            Outstanding: {fees.summary.currency} {fees.summary.outstanding_balance}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            Paid {fees.summary.currency} {fees.summary.total_paid} / Payable {fees.summary.currency}{" "}
            {fees.summary.total_payable}
          </Text>
          {fees.payments.slice(0, 3).map((p) => (
            <Text key={p.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • Receipt {p.receipt_number || "—"}: {p.currency} {p.amount} ({p.payment_date} · {p.status})
            </Text>
          ))}
        </View>
      ) : null}

      {att && att.records.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            Recent Attendance Log
          </Text>
          {att.records.slice(0, 8).map((r) => (
            <Text key={r.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • {new Date(r.session_start_at).toLocaleDateString()} · {r.subject_name} — {r.status}
            </Text>
          ))}
        </View>
      ) : (
        <MobileEmptyCard
          gateLabel="Student Attendance"
          heading="No attendance records yet"
          body="Finalized physical and online class attendance logs appear here after teacher verification."
        />
      )}
    </MobileScreenShell>
  );
}
