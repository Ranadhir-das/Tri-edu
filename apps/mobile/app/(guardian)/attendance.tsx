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
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatShortDate,
  formatShortTime,
  getInitials,
} from "../../src/utils/formatters";

type StatusFilter = "ALL" | "PRESENT" | "ABSENT" | "OTHER";

export default function GuardianAttendanceScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWard, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } =
    useGuardianWards();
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

  const pct = att?.summary.attendance_percentage;

  return (
    <MobileScreenShell
      title="Attendance"
      subtitle={selectedWard ? cleanDisplayName(selectedWard.student_name) : "Class attendance"}
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={onRefresh}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Open profile"
          onPress={() => router.push("/(guardian)/more")}
          style={styles.avatarBtn}
        >
          <Text style={styles.avatarBtnText}>{getInitials(me?.user.full_name, "P")}</Text>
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
                  {cleanDisplayName(w.student_name)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {att ? (
        <>
          <View style={styles.summaryCard}>
            <View style={styles.summaryTop}>
              <View>
                <Text style={styles.bigPct}>{pct !== null && pct !== undefined ? `${pct}%` : "—"}</Text>
                <Text style={styles.bigLabel}>Overall attendance</Text>
              </View>
              <View style={styles.statRow}>
                <View style={styles.statItem}>
                  <Text style={[styles.statVal, { color: theme.success }]}>{att.summary.present}</Text>
                  <Text style={styles.statLbl}>Present</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statVal, { color: theme.live }]}>{att.summary.absent}</Text>
                  <Text style={styles.statLbl}>Absent</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[styles.statVal, { color: theme.warning }]}>
                    {att.summary.late + att.summary.excused}
                  </Text>
                  <Text style={styles.statLbl}>Late</Text>
                </View>
              </View>
            </View>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${Math.min(100, Math.max(0, pct ?? 0))}%`,
                    backgroundColor: (pct ?? 100) >= 75 ? theme.primary : theme.warning,
                  },
                ]}
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {(
              [
                { id: "ALL", label: `All (${att.records.length})` },
                { id: "PRESENT", label: `Present (${att.summary.present})` },
                { id: "ABSENT", label: `Absent (${att.summary.absent})` },
                { id: "OTHER", label: "Other" },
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

          <MobileSectionHeader title="Class history" count={filteredRecords.length} />
          {filteredRecords.length === 0 ? (
            <MobileEmptyCard
              icon="calendar-outline"
              heading="No matching classes"
              body="No attendance entries match this filter."
            />
          ) : (
            <View style={styles.cardList}>
              {filteredRecords.slice(0, 40).map((r, idx) => (
                <View key={r.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                  <View style={styles.dateBadge}>
                    <Text style={styles.dateBadgeMain}>{formatShortDate(r.session_start_at)}</Text>
                    <Text style={styles.dateBadgeSub}>{formatShortTime(r.session_start_at)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.title}>{r.subject_name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {r.batch_name}
                    </Text>
                    {r.qr_checked_in ? (
                      <View style={styles.qrTag}>
                        <Ionicons name="checkmark-circle" size={12} color={theme.primary} />
                        <Text style={styles.qrText}>Checked in via QR</Text>
                      </View>
                    ) : null}
                    {r.note ? <Text style={styles.noteText}>{r.note}</Text> : null}
                  </View>
                  <MobileStatusPill
                    label={formatFriendlyStatus(r.status)}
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
          icon="calendar-outline"
          heading="No attendance recorded yet"
          body="Daily class attendance for your child will appear here."
        />
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBtnText: { fontSize: 13.5, fontWeight: "700", color: theme.primary },
  chipRow: { gap: 8 },
  chip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  chipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontSize: 13.5, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  summaryCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },
  summaryTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  bigPct: { fontSize: 30, fontWeight: "800", color: theme.primary, letterSpacing: -0.6 },
  bigLabel: { fontSize: 13, color: theme.inkSecondary, marginTop: 2 },
  statRow: { flexDirection: "row", gap: 18 },
  statItem: { alignItems: "center", gap: 2 },
  statVal: { fontSize: 18, fontWeight: "800" },
  statLbl: { fontSize: 12, color: theme.inkMuted },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: theme.surfaceMuted, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 4 },
  filterPill: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterPillActive: { backgroundColor: theme.primarySoft, borderColor: theme.primaryBorder },
  filterText: { fontSize: 13, fontWeight: "600", color: theme.inkSecondary },
  filterTextActive: { color: theme.primary },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 15, gap: 12 },
  dateBadge: {
    width: 64,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: theme.bg,
    alignItems: "center",
  },
  dateBadgeMain: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  dateBadgeSub: { fontSize: 11, color: theme.inkMuted, marginTop: 1 },
  title: { fontSize: 15, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 13, color: theme.inkSecondary },
  qrTag: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  qrText: { fontSize: 12, color: theme.primary, fontWeight: "600" },
  noteText: { fontSize: 12.5, color: theme.inkMuted, marginTop: 2 },
});
