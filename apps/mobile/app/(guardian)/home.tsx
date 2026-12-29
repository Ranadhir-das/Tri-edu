import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function GuardianHomeScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<
    Array<{ id: string; student_membership_id: string; student_name: string; relationship_type: string }>
  >([]);

  useEffect(() => {
    if (!client) return;
    void client
      .getVerifiedWards()
      .then(setWards)
      .catch(() => setWards([]));
  }, [client]);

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
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
          Verified Linked Student(s)
        </Text>
        {wards.length === 0 ? (
          <Text style={{ fontSize: 14, color: colors.textSecondary }}>
            No institute-verified student links yet. Unverified relationships grant zero academic access.
          </Text>
        ) : (
          wards.map((w) => (
            <Text key={w.id} style={{ fontSize: 15, fontWeight: "600", color: colors.textPrimary }}>
              {w.student_name} ({w.relationship_type})
            </Text>
          ))
        )}
      </View>

      <MobileEmptyCard
        gateLabel="Gate F / G — Family Updates"
        heading="Attendance, published results & fee receipts"
        body="Daily attendance summaries, published exam marks, and read-only fee receipts activate in Gates F and G."
      />
    </MobileScreenShell>
  );
}
