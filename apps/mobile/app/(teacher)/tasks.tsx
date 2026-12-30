import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MobileApiError, MobileAssignmentRow, MobileStudentExamRow } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherTasksScreen() {
  const { me, client } = useMobileAuth();
  const [assignments, setAssignments] = useState<MobileAssignmentRow[]>([]);
  const [exams, setExams] = useState<MobileStudentExamRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    setError(null);
    try {
      const [hw, ex] = await Promise.all([client.getAssignments(), client.getExams()]);
      setAssignments(hw);
      setExams(ex);
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Could not load faculty tasks.");
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <MobileScreenShell
      title="Tasks"
      subtitle="Homework grading & exams"
      roleLabel="Teacher"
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

      <MobileSectionHeader title="Homework Queue" count={assignments.length} />
      {assignments.length === 0 ? (
        <MobileEmptyCard
          icon="create"
          gateLabel="Homework"
          heading="No assigned homework"
          body="Homework created for your batches appears here."
        />
      ) : (
        <View style={styles.listGroup}>
          {assignments.map((a, idx) => (
            <View key={a.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.rowBetween}>
                <Text style={styles.subj}>{a.subject_name}</Text>
                <MobileStatusPill label={a.status} tone={a.status === "PUBLISHED" ? "primary" : "neutral"} />
              </View>
              <Text style={styles.title}>{a.title}</Text>
              <Text style={styles.meta}>
                {a.batch_name} · Due {new Date(a.due_at).toLocaleDateString()} · {a.submission_count ?? 0} submitted (
                {a.graded_count ?? 0} graded)
              </Text>
            </View>
          ))}
        </View>
      )}

      <MobileSectionHeader title="Examinations" count={exams.length} />
      {exams.length === 0 ? (
        <MobileEmptyCard
          icon="clipboard"
          gateLabel="Exams"
          heading="No scheduled exams"
          body="Examinations for your subjects appear here."
        />
      ) : (
        <View style={styles.listGroup}>
          {exams.map((ex, idx) => (
            <View key={ex.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.rowBetween}>
                <Text style={styles.subj}>{ex.subject_name}</Text>
                <MobileStatusPill
                  label={ex.derived_window_state}
                  tone={ex.derived_window_state === "OPEN" ? "success" : "neutral"}
                />
              </View>
              <Text style={styles.title}>{ex.title}</Text>
              <Text style={styles.meta}>
                {ex.duration_minutes}m · {ex.question_count} questions · {ex.max_marks} marks
              </Text>
            </View>
          ))}
        </View>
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
});
