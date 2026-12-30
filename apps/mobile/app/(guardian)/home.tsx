import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileSessionRow } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianHomeScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<
    Array<{ id: string; student_membership_id: string; student_name: string; relationship_type: string }>
  >([]);
  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [wardSessions, setWardSessions] = useState<MobileSessionRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const rows = await client.getVerifiedWards().catch(() => []);
      setWards(rows);
      if (rows[0]) {
        setSelectedWardId(rows[0].student_membership_id);
        const sess = await client.getSessions(rows[0].student_membership_id).catch(() => []);
        setWardSessions(sess);
      }
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelectWard = async (studentMembershipId: string) => {
    setSelectedWardId(studentMembershipId);
    if (!client) return;
    const rows = await client.getSessions(studentMembershipId).catch(() => []);
    setWardSessions(rows);
  };

  return (
    <MobileScreenShell
      title={me?.user.full_name || "Home"}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu"}
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      <MobileSectionHeader title="Linked Students" count={wards.length} />
      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="people"
          gateLabel="Guardian"
          heading="No linked students yet"
          body="Institute staff must verify your guardian relationship before student records become visible."
        />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {wards.map((w) => {
            const active = selectedWardId === w.student_membership_id;
            return (
              <TouchableOpacity
                key={w.id}
                onPress={() => handleSelectWard(w.student_membership_id)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                  {w.student_name} ({w.relationship_type})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <MobileSectionHeader title="Class Schedule" count={wardSessions.length} />
      {wardSessions.length === 0 ? (
        <MobileEmptyCard
          icon="calendar"
          gateLabel="Timetable"
          heading="No upcoming classes"
          body="Scheduled classes for the selected student appear here."
        />
      ) : (
        <View style={styles.listGroup}>
          {wardSessions.slice(0, 6).map((s, idx) => (
            <View key={s.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>{s.subject_name}</Text>
                <MobileStatusPill
                  label={s.status}
                  tone={s.status === "STARTED" ? "live" : s.status === "COMPLETED" ? "success" : "neutral"}
                />
              </View>
              <Text style={styles.meta}>
                {s.batch_name} · {new Date(s.scheduled_start_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </Text>
            </View>
          ))}
        </View>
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
  chipText: { fontSize: 12.5, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 13, gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 14, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
});
