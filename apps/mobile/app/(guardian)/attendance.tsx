import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileAttendanceHistory } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianAttendanceScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<Array<{ id: string; student_membership_id: string; student_name: string }>>([]);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);

  useEffect(() => {
    if (!client) return;
    void client
      .getVerifiedWards()
      .then((rows) => {
        setWards(rows);
        if (rows[0]) {
          void client.getWardAttendance(rows[0].student_membership_id).then(setAtt).catch(() => setAtt(null));
        }
      })
      .catch(() => setWards([]));
  }, [client]);

  return (
    <MobileScreenShell
      title="Child Attendance"
      subtitle="Verified guardian relationship re-checked on every request"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {wards.length > 1 ? (
        <View style={{ gap: 6 }}>
          {wards.map((w) => (
            <MobileActionButton
              key={w.id}
              label={`View ${w.student_name}`}
              onPress={() => {
                if (!client) return;
                void client.getWardAttendance(w.student_membership_id).then(setAtt);
              }}
            />
          ))}
        </View>
      ) : null}

      {att ? (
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
          <Text style={{ fontSize: 18, fontWeight: "700", color: colors.textPrimary }}>
            {att.summary.attendance_percentage !== null ? `${att.summary.attendance_percentage}% Attendance` : "No finalized classes"}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            Present {att.summary.present} · Late {att.summary.late} · Absent {att.summary.absent}
          </Text>
          {att.records.slice(0, 8).map((r) => (
            <Text key={r.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • {new Date(r.session_start_at).toLocaleDateString()} · {r.subject_name} — {r.status}
            </Text>
          ))}
        </View>
      ) : (
        <MobileEmptyCard
          gateLabel="Child Attendance"
          heading="No attendance records available"
          body="Only institute-verified guardian links can view a child's attendance records."
        />
      )}
    </MobileScreenShell>
  );
}
