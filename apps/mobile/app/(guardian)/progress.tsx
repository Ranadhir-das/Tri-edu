import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MobileAcademicProgress, MobileApiError } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";
import { colors, radii, spacing } from "@edtech/design-tokens";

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

  useEffect(() => {
    if (!client) return;
    let active = true;
    void (async () => {
      try {
        const w = await client.getVerifiedWards();
        if (!active) return;
        setWards(w);
        if (w[0]) setSelectedWardId(w[0].student_membership_id);
      } catch (err) {
        if (active) setError(err instanceof MobileApiError ? err.message : "Could not load verified wards.");
      }
    })();
    return () => {
      active = false;
    };
  }, [client]);

  useEffect(() => {
    if (!client || !selectedWardId) return;
    let active = true;
    void (async () => {
      try {
        const [prog, hw] = await Promise.all([
          client.getWardProgress(selectedWardId),
          client.getWardHomework(selectedWardId),
        ]);
        if (!active) return;
        setProgress(prog);
        setHomework(hw);
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof MobileApiError ? err.message : "Could not load ward progress.");
      }
    })();
    return () => {
      active = false;
    };
  }, [client, selectedWardId]);

  return (
    <MobileScreenShell
      title="Progress"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {error ? <Text style={styles.err}>{error}</Text> : null}

      {wards.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Verified Guardian Access"
          heading="No verified student links"
          body="Academic progress becomes visible only after institute staff verify your guardian relationship."
        />
      ) : (
        <>
          <View style={styles.wardRow}>
            {wards.map((w) => (
              <Pressable
                key={w.student_membership_id}
                onPress={() => setSelectedWardId(w.student_membership_id)}
                style={[
                  styles.wardChip,
                  selectedWardId === w.student_membership_id ? styles.wardChipActive : null,
                ]}
              >
                <Text
                  style={
                    selectedWardId === w.student_membership_id ? styles.wardTextActive : styles.wardText
                  }
                >
                  {w.student_name}
                </Text>
              </Pressable>
            ))}
          </View>

          {progress ? (
            <>
              <View style={styles.card}>
                <Text style={styles.label}>Published Average</Text>
                <Text style={styles.metric}>
                  {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
                </Text>
                <Text style={styles.meta}>
                  {progress.assessment_count} published exam(s) · Homework:{" "}
                  {progress.homework_summary.submitted}/{progress.homework_summary.total} completed (Read-Only)
                </Text>
              </View>

              <Text style={styles.heading}>Published Exam Results</Text>
              {progress.published_results.map((r) => (
                <View key={r.id} style={styles.card}>
                  <Text style={styles.title}>{r.exam_title}</Text>
                  <Text style={styles.meta}>
                    {r.subject_name} · {r.obtained_marks ?? "—"}/{r.max_marks} ({r.percentage ?? "—"}%) · {r.outcome}
                  </Text>
                  {r.approved_feedback ? <Text style={styles.feedback}>{r.approved_feedback}</Text> : null}
                </View>
              ))}

              <Text style={styles.heading}>Homework Completion (Read-Only)</Text>
              {homework.map((h, idx) => (
                <View key={`${h.assignment_title}-${idx}`} style={styles.card}>
                  <Text style={styles.title}>{h.assignment_title}</Text>
                  <Text style={styles.meta}>
                    {h.subject_name} · Status: {h.submission_status}
                    {h.published_marks ? ` · ${h.published_marks}/${h.max_marks}` : ""}
                  </Text>
                  {h.published_feedback ? <Text style={styles.feedback}>{h.published_feedback}</Text> : null}
                </View>
              ))}
            </>
          ) : null}
        </>
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  wardRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: spacing[2] },
  wardChip: {
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  wardChipActive: { borderColor: colors.teal700, backgroundColor: "#F0FDFA" },
  wardText: { fontSize: 12, color: colors.textPrimary },
  wardTextActive: { fontSize: 12, fontWeight: "700", color: colors.teal700 },
  heading: { fontSize: 14, fontWeight: "700", color: colors.textPrimary, marginTop: spacing[2], marginBottom: spacing[1] },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    marginBottom: spacing[2],
  },
  label: { fontSize: 12, color: colors.textMuted },
  metric: { fontSize: 22, fontWeight: "700", color: colors.teal700, marginVertical: 2 },
  title: { fontSize: 14, fontWeight: "600", color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  feedback: { fontSize: 12, color: "#166534", marginTop: 4 },
  err: { backgroundColor: "#FEF2F2", color: "#991B1B", padding: 10, borderRadius: radii.sm, fontSize: 12 },
});
