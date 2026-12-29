import React, { useCallback, useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileAttendanceHistory, MobileSessionRow } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function StudentTodayScreen() {
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [qrToken, setQrToken] = useState("");
  const [qrFeedback, setQrFeedback] = useState("");

  const load = useCallback(async () => {
    if (!client) return;
    try {
      const [se, at] = await Promise.all([
        client.getSessions().catch(() => []),
        client.getMyAttendance().catch(() => null),
      ]);
      setSessions(se);
      setAtt(at);
    } catch {
      // handled gracefully
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleQrSubmit = async () => {
    if (!client || !qrToken.trim()) return;
    try {
      await client.submitQrCheckIn(qrToken.trim());
      setQrToken("");
      setQrFeedback("Check-in evidence recorded. Final attendance requires teacher verification.");
      await load();
    } catch (err) {
      setQrFeedback(err instanceof Error ? err.message : "Check-in rejected.");
    }
  };

  return (
    <MobileScreenShell
      title="Today"
      subtitle={`Welcome, ${me?.user.full_name || "Student"}`}
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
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
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
          Classroom QR Check-In (Evidence Only)
        </Text>
        <TextInput
          value={qrToken}
          onChangeText={setQrToken}
          placeholder="Paste rotating classroom QR token"
          autoCapitalize="none"
          style={{
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 6,
            padding: 10,
            fontSize: 13,
            color: colors.textPrimary,
          }}
        />
        <MobileActionButton label="Submit Check-In Evidence" onPress={handleQrSubmit} />
        {qrFeedback ? <Text style={{ fontSize: 12, color: colors.teal700 }}>{qrFeedback}</Text> : null}
      </View>

      {att ? (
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
            My Attendance Summary
          </Text>
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.textPrimary }}>
            {att.summary.attendance_percentage !== null ? `${att.summary.attendance_percentage}%` : "No finalized classes yet"}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            Present {att.summary.present} · Late {att.summary.late} · Absent {att.summary.absent}
          </Text>
        </View>
      ) : null}

      {sessions.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Student Timetable"
          heading="No upcoming classes scheduled"
          body="Enrolled physical, online, and hybrid classes appear here once your institute publishes a batch timetable."
        />
      ) : (
        sessions.slice(0, 5).map((s) => (
          <View
            key={s.id}
            style={{
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderDefault,
              borderRadius: 8,
              padding: 14,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "600", color: colors.textPrimary }}>
              {s.subject_name} · {s.batch_name}
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
              {new Date(s.scheduled_start_at).toLocaleString()} · {s.teacher_name} · {s.status}
            </Text>
          </View>
        ))
      )}
    </MobileScreenShell>
  );
}
