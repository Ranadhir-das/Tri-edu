import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileSessionRow } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianHomeScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<
    Array<{ id: string; student_membership_id: string; student_name: string; relationship_type: string }>
  >([]);
  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [wardSessions, setWardSessions] = useState<MobileSessionRow[]>([]);

  useEffect(() => {
    if (!client) return;
    void client
      .getVerifiedWards()
      .then((rows) => {
        setWards(rows);
        if (rows[0]) {
          setSelectedWardId(rows[0].student_membership_id);
          void client.getSessions(rows[0].student_membership_id).then(setWardSessions).catch(() => setWardSessions([]));
        }
      })
      .catch(() => setWards([]));
  }, [client]);

  const handleSelectWard = async (studentMembershipId: string) => {
    setSelectedWardId(studentMembershipId);
    if (!client) return;
    const rows = await client.getSessions(studentMembershipId).catch(() => []);
    setWardSessions(rows);
  };

  return (
    <MobileScreenShell
      title="Guardian Home"
      subtitle={`Verified family overview for ${me?.user.full_name || "Guardian"}`}
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.borderDefault,
          borderRadius: 8,
          padding: 16,
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
          Verified Linked Student(s)
        </Text>
        {wards.length === 0 ? (
          <Text style={{ fontSize: 14, color: colors.textSecondary }}>
            No institute-verified student links yet. Unverified or revoked relationships grant zero academic or financial access.
          </Text>
        ) : (
          wards.map((w) => (
            <MobileActionButton
              key={w.id}
              label={`${selectedWardId === w.student_membership_id ? "● " : ""}${w.student_name} (${w.relationship_type})`}
              onPress={() => handleSelectWard(w.student_membership_id)}
            />
          ))
        )}
      </View>

      {wardSessions.length > 0 ? (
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
            Child&apos;s Scheduled Classes ({wardSessions.length})
          </Text>
          {wardSessions.slice(0, 5).map((s) => (
            <Text key={s.id} style={{ fontSize: 13, color: colors.textPrimary }}>
              • {s.subject_name} ({s.batch_code}) — {new Date(s.scheduled_start_at).toLocaleString()} [{s.status}]
            </Text>
          ))}
        </View>
      ) : (
        <MobileEmptyCard
          gateLabel="Verified Child Timetable"
          heading="No upcoming sessions for selected child"
          body="Use the Attendance and Fees tabs below to inspect your verified child's records. Published exam results activate in Gate G."
        />
      )}
    </MobileScreenShell>
  );
}
