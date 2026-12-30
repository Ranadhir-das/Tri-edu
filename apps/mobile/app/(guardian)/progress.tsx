import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MobileAcademicProgress, MobileApiError } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

interface WardSummary {
  id: string;
  student_membership_id: string;
  student_name: string;
  relationship_type: string;
}

export default function GuardianProgressScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<WardSummary[]>([]);
  const [selectedWardId, setSelectedWardId] = useState<string>("");
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [homework, setHomework] = useState<
    Array<{
      assignment_title: string;
      subject_name: string;
      submission_status: string;
      published_marks: string | null;
      max_marks: string | null;
      published_feedback: string | null;
    }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadWard = useCallback(
    async (wardId: string) => {
      if (!client || !wardId) return;
      try {
        const [prog, hw] = await Promise.all([
          client.getWardProgress(wardId),
          client.getWardHomework(wardId),
        ]);
        setProgress(prog);
        setHomework(hw);
        setError(null);
      } catch (err) {
        setError(err instanceof MobileApiError ? err.message : "Could not load academic progress.");
      }
    },
    [client],
  );

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const w = await client.getVerifiedWards();
      setWards(w);
      if (w[0]) {
        const target = selectedWardId || w[0].student_membership_id;
        setSelectedWardId(target);
        await loadWard(target);
      }
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Could not load linked students.");
    } finally {
      setRefreshing(false);
    }
  }, [client, selectedWardId, loadWard]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <MobileScreenShell
      title="Progress"
      subtitle="Published exam results & homework"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {error ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={15} color={theme.live} />
          <Text style={styles.errText}>{error}</Text>
        </View>
      ) : null}

      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="stats-chart"
          gateLabel="Guardian"
          heading="No linked students"
          body="Academic progress appears here once your guardian link is verified."
        />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {wards.map((w) => {
              const active = selectedWardId === w.student_membership_id;
              return (
                <TouchableOpacity
                  key={w.student_membership_id}
                  onPress={() => {
                    setSelectedWardId(w.student_membership_id);
                    void loadWard(w.student_membership_id);
                  }}
                  style={[styles.chip, active ? styles.chipActive : null]}
                >
                  <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                    {w.student_name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {progress ? (
            <>
              <View style={styles.metricStrip}>
                <View style={styles.cell}>
                  <Text style={[styles.val, { color: theme.primary }]}>
                    {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
                  </Text>
                  <Text style={styles.lbl}>Average</Text>
                </View>
                <View style={styles.div} />
                <View style={styles.cell}>
                  <Text style={styles.val}>{progress.assessment_count}</Text>
                  <Text style={styles.lbl}>Exams</Text>
                </View>
                <View style={styles.div} />
                <View style={styles.cell}>
                  <Text style={styles.val}>
                    {progress.homework_summary.submitted}/{progress.homework_summary.total}
                  </Text>
                  <Text style={styles.lbl}>Homework</Text>
                </View>
              </View>

              <MobileSectionHeader title="Published Results" count={progress.published_results.length} />
              <View style={styles.listGroup}>
                {progress.published_results.map((r, idx) => (
                  <View key={r.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subj}>{r.subject_name}</Text>
                      <MobileStatusPill
                        label={r.outcome}
                        tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "success" : "warning"}
                      />
                    </View>
                    <Text style={styles.title}>{r.exam_title}</Text>
                    <Text style={styles.meta}>
                      {r.obtained_marks ?? "—"}/{r.max_marks} ({r.percentage ?? "—"}%)
                    </Text>
                    {r.approved_feedback ? <Text style={styles.feedback}>{r.approved_feedback}</Text> : null}
                  </View>
                ))}
              </View>

              <MobileSectionHeader title="Homework" count={homework.length} />
              <View style={styles.listGroup}>
                {homework.map((h, idx) => (
                  <View key={`${h.assignment_title}-${idx}`} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subj}>{h.subject_name}</Text>
                      <MobileStatusPill label={h.submission_status} tone="neutral" />
                    </View>
                    <Text style={styles.title}>{h.assignment_title}</Text>
                    {h.published_marks ? (
                      <Text style={styles.meta}>
                        Score: {h.published_marks}/{h.max_marks}
                      </Text>
                    ) : null}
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
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.liveSoft,
    borderWidth: 1,
    borderColor: theme.liveBorder,
    borderRadius: 10,
    padding: 10,
  },
  errText: { flex: 1, color: theme.live, fontSize: 12 },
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
  row: { padding: 13, gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subj: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  title: { fontSize: 14, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
  feedback: { fontSize: 12, color: theme.success, marginTop: 2 },
});
