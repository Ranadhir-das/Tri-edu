import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileBatchRow } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherStudentsScreen() {
  const { me, client } = useMobileAuth();
  const [batches, setBatches] = useState<MobileBatchRow[]>([]);
  const [roster, setRoster] = useState<{
    batch: MobileBatchRow;
    enrollments: Array<{ id: string; student_name: string; admission_number: string; status: string }>;
  } | null>(null);

  useEffect(() => {
    if (!client) return;
    void client
      .getBatches()
      .then((rows) => {
        setBatches(rows);
        if (rows[0]) {
          void client.getBatchRoster(rows[0].id).then(setRoster).catch(() => setRoster(null));
        }
      })
      .catch(() => setBatches([]));
  }, [client]);

  return (
    <MobileScreenShell
      title="Assigned Students"
      subtitle="Scoped to your assigned teaching batches (no financial data exposed)"
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {batches.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Teacher Rosters"
          heading="No assigned batches"
          body="Batch student rosters appear once you are assigned to a batch."
        />
      ) : (
        <>
          <View style={{ gap: 8 }}>
            {batches.map((b) => (
              <MobileActionButton
                key={b.id}
                label={`${b.name} (${b.active_enrollment_count}/${b.capacity})`}
                onPress={() => {
                  if (!client) return;
                  void client.getBatchRoster(b.id).then(setRoster);
                }}
              />
            ))}
          </View>
          {roster ? (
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
                {roster.batch.name} Roster ({roster.enrollments.length})
              </Text>
              {roster.enrollments.map((e) => (
                <Text key={e.id} style={{ fontSize: 13, color: colors.textPrimary }}>
                  • {e.student_name} ({e.admission_number}) — {e.status}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      )}
    </MobileScreenShell>
  );
}
