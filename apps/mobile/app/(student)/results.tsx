import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MobileAcademicProgress, MobileApiError } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";
import { colors, radii, spacing } from "@edtech/design-tokens";

export default function StudentResultsScreen() {
  const { me, client } = useMobileAuth();
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let active = true;
    void (async () => {
      try {
        const data = await client.getMyProgress();
        if (active) setProgress(data);
      } catch (err) {
        if (active) setError(err instanceof MobileApiError ? err.message : "Could not load published results.");
      }
    })();
    return () => {
      active = false;
    };
  }, [client]);

  return (
    <MobileScreenShell
      title="Results"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {error ? <Text style={styles.err}>{error}</Text> : null}

      {progress ? (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>Published Mean Score</Text>
            <Text style={styles.metric}>
              {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
            </Text>
            <Text style={styles.meta}>
              Based on {progress.assessment_count} published exam(s) · Homework:{" "}
              {progress.homework_summary.submitted}/{progress.homework_summary.total} submitted
            </Text>
          </View>

          {progress.published_results.length === 0 ? (
            <MobileEmptyCard
              gateLabel="Results"
              heading="No published results yet"
              body="Unpublished draft marks remain hidden until authorized publication."
            />
          ) : (
            progress.published_results.map((r) => (
              <View key={r.id} style={styles.card}>
                <Text style={styles.title}>{r.exam_title}</Text>
                <Text style={styles.meta}>
                  {r.subject_name} · {r.outcome} {r.grade_label ? `(${r.grade_label})` : ""}
                </Text>
                <Text style={styles.score}>
                  {r.obtained_marks ?? "—"} / {r.max_marks} ({r.percentage ?? "—"}%)
                </Text>
                {r.approved_feedback ? <Text style={styles.feedback}>{r.approved_feedback}</Text> : null}
                {r.revision_count > 0 ? (
                  <Text style={styles.rev}>Amended ({r.revision_count} audited revision)</Text>
                ) : null}
              </View>
            ))
          )}
        </>
      ) : (
        <MobileEmptyCard
          gateLabel="Loading"
          heading="Loading published academic progress"
          body="Fetching strictly authorized published results from your institute..."
        />
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    marginBottom: spacing[2],
  },
  label: { fontSize: 12, color: colors.textMuted },
  metric: { fontSize: 24, fontWeight: "700", color: colors.teal700, marginVertical: 2 },
  title: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  score: { fontSize: 14, fontWeight: "700", color: colors.textPrimary, marginTop: 6 },
  feedback: { fontSize: 12, color: "#166534", marginTop: 4 },
  rev: { fontSize: 11, color: "#92400E", marginTop: 4 },
  err: { backgroundColor: "#FEF2F2", color: "#991B1B", padding: 10, borderRadius: radii.sm, fontSize: 12 },
});
