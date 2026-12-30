import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileAttendanceHistory } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianAttendanceScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<Array<{ id: string; student_membership_id: string; student_name: string }>>([]);
  const [selectedId, setSelectedId] = useState("");
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const rows = await client.getVerifiedWards().catch(() => []);
      setWards(rows);
      if (rows[0]) {
        setSelectedId(rows[0].student_membership_id);
        const a = await client.getWardAttendance(rows[0].student_membership_id).catch(() => null);
        setAtt(a);
      }
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelect = async (id: string) => {
    setSelectedId(id);
    if (!client) return;
    const a = await client.getWardAttendance(id).catch(() => null);
    setAtt(a);
  };

  return (
    <MobileScreenShell
      title="Attendance"
      subtitle="Verified student attendance history"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {wards.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {wards.map((w) => {
            const active = selectedId === w.student_membership_id;
            return (
              <TouchableOpacity
                key={w.id}
                onPress={() => handleSelect(w.student_membership_id)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{w.student_name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {att ? (
        <>
          <View style={styles.metricStrip}>
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.primary }]}>
                {att.summary.attendance_percentage !== null ? `${att.summary.attendance_percentage}%` : "—"}
              </Text>
              <Text style={styles.lbl}>Overall</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.success }]}>{att.summary.present}</Text>
              <Text style={styles.lbl}>Present</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.live }]}>{att.summary.absent}</Text>
              <Text style={styles.lbl}>Absent</Text>
            </View>
          </View>

          <MobileSectionHeader title="Recent Classes" count={att.records.length} />
          <View style={styles.listGroup}>
            {att.records.slice(0, 12).map((r, idx) => (
              <View key={r.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.subject_name}</Text>
                  <Text style={styles.meta}>{new Date(r.session_start_at).toLocaleDateString()}</Text>
                </View>
                <MobileStatusPill
                  label={r.status}
                  tone={r.status === "PRESENT" ? "success" : r.status === "ABSENT" ? "live" : "warning"}
                />
              </View>
            ))}
          </View>
        </>
      ) : (
        <MobileEmptyCard
          icon="calendar"
          gateLabel="Attendance"
          heading="No attendance records"
          body="Finalized attendance history for your verified student appears here."
        />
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
  metricStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 14,
  },
  cell: { flex: 1, alignItems: "center", gap: 2 },
  val: { fontSize: 18, fontWeight: "800", color: theme.ink },
  lbl: { fontSize: 11, color: theme.inkMuted },
  div: { width: 1, height: 26, backgroundColor: theme.border },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 13, gap: 8 },
  title: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  meta: { fontSize: 11.5, color: theme.inkMuted },
});
