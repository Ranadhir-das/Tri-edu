import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { MobileAcademicProgress, MobileApiError } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function StudentResultsScreen() {
  const { me, client } = useMobileAuth();
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    setError(null);
    try {
      const data = await client.getMyProgress();
      setProgress(data);
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Could not load published results.");
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const hwPct =
    progress && progress.homework_summary.total > 0
      ? Math.round((progress.homework_summary.submitted / progress.homework_summary.total) * 100)
      : 0;

  return (
    <MobileScreenShell
      title="Results & Progress"
      subtitle="Published marks, subject mastery, and verified teacher feedback."
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {error ? <Text style={styles.err}>{error}</Text> : null}

      {progress ? (
        <>
          {/* Performance Summary Hero */}
          <View style={styles.heroCard}>
            <Text style={styles.heroKicker}>PUBLISHED ACADEMIC STANDING</Text>
            <View style={styles.heroRow}>
              <Text style={styles.heroMetric}>
                {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
              </Text>
              <View style={styles.heroMetaCol}>
                <Text style={styles.heroSub}>
                  {progress.assessment_count} published exam(s)
                </Text>
                <Text style={styles.heroSub}>
                  Homework: {progress.homework_summary.submitted}/{progress.homework_summary.total} submitted ({hwPct}%)
                </Text>
              </View>
            </View>
          </View>

          {/* Subject-Wise Performance Bars */}
          {progress.subject_performance.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionKicker}>SUBJECT PERFORMANCE</Text>
              {progress.subject_performance.map((sp) => {
                const pct = Math.min(100, Math.max(0, Number(sp.average_percentage) || 0));
                return (
                  <View key={sp.subject_name} style={styles.barRow}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subjectLabel}>{sp.subject_name}</Text>
                      <Text style={styles.pctLabel}>{sp.average_percentage}%</Text>
                    </View>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          {
                            width: `${pct}%`,
                            backgroundColor: pct >= 70 ? theme.pine : theme.terracotta,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          <MobileSectionHeader title="Published Examinations" count={progress.published_results.length} />

          {progress.published_results.length === 0 ? (
            <MobileEmptyCard
              gateLabel="Results"
              heading="No published results yet"
              body="Unpublished draft marks remain hidden until officially reviewed and released by your institute."
            />
          ) : (
            progress.published_results.map((r) => (
              <View key={r.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionKicker}>{r.subject_name.toUpperCase()}</Text>
                  <MobileStatusPill
                    label={r.grade_label ? `${r.outcome} · ${r.grade_label}` : r.outcome}
                    tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "pine" : "terracotta"}
                  />
                </View>
                <Text style={styles.title}>{r.exam_title}</Text>
                <View style={styles.scoreRow}>
                  <Text style={styles.scoreMain}>
                    {r.obtained_marks ?? "—"} <Text style={styles.scoreMax}>/ {r.max_marks}</Text>
                  </Text>
                  <Text style={styles.scorePct}>{r.percentage !== null ? `${r.percentage}%` : "—"}</Text>
                </View>
                {r.approved_feedback ? (
                  <View style={styles.feedbackBox}>
                    <Text style={styles.feedbackText}>“{r.approved_feedback}”</Text>
                  </View>
                ) : null}
                {r.revision_count > 0 ? (
                  <Text style={styles.rev}>
                    Amended ({r.revision_count} audited revision{r.revision_count > 1 ? "s" : ""})
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </>
      ) : (
        <MobileEmptyCard
          gateLabel="Loading"
          heading="Loading published academic progress"
          body="Fetching your authorized marks and subject breakdown..."
        />
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: theme.pine,
    borderRadius: 18,
    padding: 18,
    gap: 10,
    elevation: 2,
  },
  heroKicker: { fontSize: 10, fontWeight: "700", color: "#B7DFC9", letterSpacing: 1.4 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  heroMetric: { fontSize: 34, fontWeight: "800", color: "#FFFFFF" },
  heroMetaCol: { flex: 1, gap: 3 },
  heroSub: { fontSize: 12.5, color: "#D7ECE0", fontWeight: "500" },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 15,
    padding: 16,
    gap: 10,
    elevation: 1,
  },
  sectionKicker: { fontSize: 10.5, fontWeight: "800", color: theme.pine, letterSpacing: 1 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  barRow: { gap: 5 },
  subjectLabel: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  pctLabel: { fontSize: 13, fontWeight: "800", color: theme.pine },
  track: { height: 8, backgroundColor: theme.linen, borderRadius: 999, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999 },

  title: { fontSize: 15.5, fontWeight: "700", color: theme.ink },
  scoreRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingTop: 2,
  },
  scoreMain: { fontSize: 20, fontWeight: "800", color: theme.ink },
  scoreMax: { fontSize: 13.5, fontWeight: "600", color: theme.inkMuted },
  scorePct: { fontSize: 16, fontWeight: "800", color: theme.pine },
  feedbackBox: {
    backgroundColor: theme.pineSoft,
    borderLeftWidth: 3,
    borderLeftColor: theme.pine,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  feedbackText: { fontSize: 12.5, color: theme.pineDeep, lineHeight: 18 },
  rev: { fontSize: 11.5, color: theme.terracotta, fontWeight: "600" },
  err: {
    backgroundColor: theme.dangerSoft,
    color: theme.danger,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    padding: 11,
    borderRadius: 10,
    fontSize: 12.5,
  },
});
