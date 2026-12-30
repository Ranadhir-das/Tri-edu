import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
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
      setError(err instanceof MobileApiError ? err.message : "Could not load results.");
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <MobileScreenShell
      title="Results"
      subtitle="Published exam scores & feedback"
      roleLabel="Student"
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

      {progress ? (
        <>
          {/* Clean Horizontal Summary Strip */}
          <View style={styles.metricStrip}>
            <View style={styles.metricCell}>
              <Text style={[styles.metricValue, { color: theme.primary }]}>
                {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
              </Text>
              <Text style={styles.metricLabel}>Average</Text>
            </View>
            <View style={styles.metricDiv} />
            <View style={styles.metricCell}>
              <Text style={styles.metricValue}>{progress.assessment_count}</Text>
              <Text style={styles.metricLabel}>Exams</Text>
            </View>
            <View style={styles.metricDiv} />
            <View style={styles.metricCell}>
              <Text style={styles.metricValue}>
                {progress.homework_summary.submitted}/{progress.homework_summary.total}
              </Text>
              <Text style={styles.metricLabel}>Homework</Text>
            </View>
          </View>

          {/* Subject Breakdown Bars */}
          {progress.subject_performance.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Subject Performance</Text>
              {progress.subject_performance.map((sp) => {
                const pct = Math.min(100, Math.max(0, Number(sp.average_percentage) || 0));
                return (
                  <View key={sp.subject_name} style={styles.barItem}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.subjName}>{sp.subject_name}</Text>
                      <Text style={styles.subjPct}>{sp.average_percentage}%</Text>
                    </View>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          {
                            width: `${pct}%`,
                            backgroundColor: pct >= 70 ? theme.primary : theme.warning,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          <MobileSectionHeader title="Published Results" count={progress.published_results.length} />

          {progress.published_results.length === 0 ? (
            <MobileEmptyCard
              icon="stats-chart"
              gateLabel="Results"
              heading="No published results yet"
              body="Results appear here once reviewed and released by your institute."
            />
          ) : (
            <View style={styles.listGroup}>
              {progress.published_results.map((r, idx) => (
                <View key={r.id} style={[styles.resultRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.subjTag}>{r.subject_name}</Text>
                    <MobileStatusPill
                      label={r.grade_label ? `${r.outcome} · ${r.grade_label}` : r.outcome}
                      tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "success" : "warning"}
                    />
                  </View>
                  <Text style={styles.examTitle}>{r.exam_title}</Text>
                  <View style={styles.scoreRow}>
                    <Text style={styles.scoreNum}>
                      {r.obtained_marks ?? "—"} <Text style={styles.scoreMax}>/ {r.max_marks}</Text>
                    </Text>
                    <Text style={styles.scorePct}>
                      {r.percentage !== null ? `${r.percentage}%` : "—"}
                    </Text>
                  </View>
                  {r.approved_feedback ? (
                    <View style={styles.feedbackRow}>
                      <Ionicons name="chatbubble-ellipses" size={13} color={theme.primary} />
                      <Text style={styles.feedbackText}>{r.approved_feedback}</Text>
                    </View>
                  ) : null}
                  {r.revision_count > 0 ? (
                    <Text style={styles.revText}>
                      Revised ({r.revision_count})
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </>
      ) : (
        <MobileEmptyCard
          icon="stats-chart"
          gateLabel="Loading"
          heading="Loading results"
          body="Fetching your published grades and academic progress..."
        />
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

  metricStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 14,
  },
  metricCell: { flex: 1, alignItems: "center", gap: 2 },
  metricValue: { fontSize: 19, fontWeight: "800", color: theme.ink },
  metricLabel: { fontSize: 11, fontWeight: "500", color: theme.inkMuted },
  metricDiv: { width: 1, height: 28, backgroundColor: theme.border },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 13.5, fontWeight: "700", color: theme.ink },
  barItem: { gap: 5 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  subjName: { fontSize: 13, fontWeight: "600", color: theme.ink },
  subjPct: { fontSize: 12.5, fontWeight: "700", color: theme.primary },
  track: { height: 6, backgroundColor: theme.surfaceMuted, borderRadius: 4, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4 },

  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  resultRow: { padding: 14, gap: 5 },
  subjTag: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  examTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  scoreRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 2 },
  scoreNum: { fontSize: 18, fontWeight: "800", color: theme.ink },
  scoreMax: { fontSize: 12.5, fontWeight: "500", color: theme.inkMuted },
  scorePct: { fontSize: 14.5, fontWeight: "700", color: theme.primary },
  feedbackRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    backgroundColor: theme.bg,
    borderRadius: 8,
    padding: 9,
    marginTop: 4,
  },
  feedbackText: { flex: 1, fontSize: 12, color: theme.inkSecondary, lineHeight: 17 },
  revText: { fontSize: 11, color: theme.warning, fontWeight: "600" },
});
