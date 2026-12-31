import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { MobileAttendanceHistory } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

type StatusFilter = "ALL" | "PRESENT" | "ABSENT" | "OTHER";

export default function GuardianAttendanceScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } = useGuardianWards();
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [refreshing, setRefreshing] = useState(false);

  const loadAttendance = useCallback(
    async (wardId: string) => {
      if (!client || !wardId) {
        setAtt(null);
        return;
      }
      const a = await client.getWardAttendance(wardId).catch(() => null);
      setAtt(a);
    },
    [client],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshWardsAndInboxCount();
      if (selectedWardId) await loadAttendance(selectedWardId);
    } finally {
      setRefreshing(false);
    }
  }, [refreshWardsAndInboxCount, selectedWardId, loadAttendance]);

  useEffect(() => {
    void loadAttendance(selectedWardId);
  }, [selectedWardId, loadAttendance]);

  const filteredRecords = (att?.records || []).filter((r) => {
    if (filter === "ALL") return true;
    if (filter === "PRESENT") return r.status === "PRESENT";
    if (filter === "ABSENT") return r.status === "ABSENT";
    return r.status !== "PRESENT" && r.status !== "ABSENT";
  });

  return (
    <MobileScreenShell
      title="Attendance"
      subtitle="Daily class attendance & percentage"
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={onRefresh}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Account and profile"
          onPress={() => router.push("/(guardian)/more")}
          style={styles.profileBtn}
        >
          <Ionicons name="person-circle" size={24} color={theme.inkSecondary} />
        </TouchableOpacity>
      }
    >
      {wards.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {wards.map((w) => {
            const active = selectedWardId === w.student_membership_id;
            return (
              <TouchableOpacity
                key={w.id}
                onPress={() => setSelectedWardId(w.student_membership_id)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                  {w.student_name}
                </Text>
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
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.warning }]}>
                {att.summary.late + att.summary.excused}
              </Text>
              <Text style={styles.lbl}>Late / Exc</Text>
            </View>
          </View>

          {att.summary.formula_rule ? (
            <Text style={styles.formulaNote}>Calculation: {att.summary.formula_rule}</Text>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {(
              [
                { id: "ALL", label: `All (${att.records.length})` },
                { id: "PRESENT", label: `Present (${att.summary.present})` },
                { id: "ABSENT", label: `Absent (${att.summary.absent})` },
                { id: "OTHER", label: "Late / Unmarked" },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => setFilter(f.id)}
                  style={[styles.filterPill, active ? styles.filterPillActive : null]}
                >
                  <Text style={[styles.filterText, active ? styles.filterTextActive : null]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <MobileSectionHeader title="Class Attendance Log" count={filteredRecords.length} />
          {filteredRecords.length === 0 ? (
            <MobileEmptyCard
              icon="calendar"
              gateLabel="Attendance"
              heading="No matching classes"
              body="No attendance records match the selected filter."
            />
          ) : (
            <View style={styles.listGroup}>
              {filteredRecords.slice(0, 40).map((r, idx) => (
                <View key={r.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.title}>{r.subject_name}</Text>
                    <Text style={styles.meta}>
                      {r.batch_name} ·{" "}
                      {new Date(r.session_start_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Text>
                    {r.qr_checked_in ? (
                      <View style={styles.qrTag}>
                        <Ionicons name="qr-code" size={11} color={theme.primary} />
                        <Text style={styles.qrText}>QR check-in verified</Text>
                      </View>
                    ) : null}
                    {r.note ? <Text style={styles.noteText}>Note: {r.note}</Text> : null}
                  </View>
                  <MobileStatusPill
                    label={r.status}
                    tone={
                      r.status === "PRESENT"
                        ? "success"
                        : r.status === "ABSENT"
                          ? "live"
                          : r.status === "UNMARKED"
                            ? "neutral"
                            : "warning"
                    }
                  />
                </View>
              ))}
            </View>
          )}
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
  profileBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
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
  filterPill: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterPillActive: { backgroundColor: theme.primarySoft, borderColor: theme.primaryBorder },
  filterText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  filterTextActive: { color: theme.primary },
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
  val: { fontSize: 17, fontWeight: "800", color: theme.ink },
  lbl: { fontSize: 10.5, color: theme.inkMuted },
  div: { width: 1, height: 26, backgroundColor: theme.border },
  formulaNote: { fontSize: 11, color: theme.inkMuted, marginTop: -4 },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 13, gap: 10 },
  title: { fontSize: 13.5, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 11.5, color: theme.inkSecondary },
  qrTag: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  qrText: { fontSize: 11, color: theme.primary, fontWeight: "600" },
  noteText: { fontSize: 11.5, color: theme.inkMuted, marginTop: 2 },
});
