import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MobileApiError, MobileAssignmentRow, MobileStudentExamRow } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";
import { colors, radii, spacing } from "@edtech/design-tokens";

export default function TeacherTasksScreen() {
  const { me, client } = useMobileAuth();
  const [assignments, setAssignments] = useState<MobileAssignmentRow[]>([]);
  const [exams, setExams] = useState<MobileStudentExamRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let active = true;
    void (async () => {
      try {
        const [hw, ex] = await Promise.all([client.getAssignments(), client.getExams()]);
        if (active) {
          setAssignments(hw);
          setExams(ex);
        }
      } catch (err) {
        if (active) setError(err instanceof MobileApiError ? err.message : "Could not load faculty tasks.");
      }
    })();
    return () => {
      active = false;
    };
  }, [client]);

  return (
    <MobileScreenShell
      title="Tasks & Grading"
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {error ? <Text style={styles.err}>{error}</Text> : null}

      <Text style={styles.heading}>Assigned Homework Queue ({assignments.length})</Text>
      {assignments.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Homework"
          heading="No assigned homework"
          body="Create or manage homework for your assigned batches from web or mobile."
        />
      ) : (
        assignments.map((a) => (
          <View key={a.id} style={styles.card}>
            <Text style={styles.title}>{a.title}</Text>
            <Text style={styles.meta}>
              {a.batch_name} · {a.subject_name} · Due {new Date(a.due_at).toLocaleDateString()}
            </Text>
            <Text style={styles.count}>
              Submissions: {a.submission_count ?? 0} ({a.graded_count ?? 0} graded) · {a.status}
            </Text>
          </View>
        ))
      )}

      <Text style={styles.heading}>Assessment Schedule ({exams.length})</Text>
      {exams.map((ex) => (
        <View key={ex.id} style={styles.card}>
          <Text style={styles.title}>{ex.title}</Text>
          <Text style={styles.meta}>
            {ex.subject_name} · {ex.duration_minutes}m · {ex.derived_window_state}
          </Text>
        </View>
      ))}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 15, fontWeight: "700", color: colors.textPrimary, marginTop: spacing[2], marginBottom: spacing[1] },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    marginBottom: spacing[2],
  },
  title: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  count: { fontSize: 12, fontWeight: "600", color: colors.teal700, marginTop: 6 },
  err: { backgroundColor: "#FEF2F2", color: "#991B1B", padding: 10, borderRadius: radii.sm, fontSize: 12 },
});
