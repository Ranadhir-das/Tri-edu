import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileBatchRow } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherStudentsScreen() {
  const { me, client } = useMobileAuth();
  const [batches, setBatches] = useState<MobileBatchRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [roster, setRoster] = useState<{
    batch: MobileBatchRow;
    enrollments: Array<{ id: string; student_name: string; admission_number: string; status: string }>;
  } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const rows = await client.getBatches().catch(() => [] as MobileBatchRow[]);
      setBatches(rows);
      if (rows[0]) {
        setSelectedId(rows[0].id);
        const r = await client.getBatchRoster(rows[0].id).catch(() => null);
        setRoster(r);
      }
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelectBatch = async (id: string) => {
    setSelectedId(id);
    if (!client) return;
    const r = await client.getBatchRoster(id).catch(() => null);
    setRoster(r);
  };

  return (
    <MobileScreenShell
      title="Students"
      subtitle="Assigned batch rosters"
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {batches.length === 0 ? (
        <MobileEmptyCard
          icon="people"
          gateLabel="Rosters"
          heading="No assigned batches"
          body="Batch student rosters appear here once assigned."
        />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {batches.map((b) => {
              const active = selectedId === b.id;
              return (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => handleSelectBatch(b.id)}
                  style={[styles.chip, active ? styles.chipActive : null]}
                >
                  <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                    {b.name} ({b.active_enrollment_count}/{b.capacity})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {roster ? (
            <>
              <MobileSectionHeader title={roster.batch.name} count={roster.enrollments.length} />
              <View style={styles.listGroup}>
                {roster.enrollments.map((e, idx) => (
                  <View key={e.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                    <View style={styles.avatar}>
                      <Ionicons name="person" size={16} color={theme.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{e.student_name}</Text>
                      <Text style={styles.meta}>{e.admission_number}</Text>
                    </View>
                    <MobileStatusPill
                      label={e.status}
                      tone={e.status === "ACTIVE" ? "success" : "neutral"}
                    />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </>
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  chipRow: { gap: 7 },
  chip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 12, gap: 10 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 14, fontWeight: "600", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
});
