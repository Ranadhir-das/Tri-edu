import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MobileAcademicProgress, MobileApiError } from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileDetailSheet,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { formatFriendlyStatus, formatFullDate } from "../../src/utils/formatters";

type ResultItem = MobileAcademicProgress["published_results"][number];

export default function StudentResultsScreen() {
  const { me, client } = useMobileAuth();
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [selectedResult, setSelectedResult] = useState<ResultItem | null>(null);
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
          <Ionicons name="alert-circle" size={16} color={theme.live} />
          <Text style={styles.errText}>{error}</Text>
        </View>
      ) : null}

      {progress ? (
        <>
          <View style={styles.summaryCard}>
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

          {progress.subject_performance.length > 0 ? (
            <>
              <MobileSectionHeader title="By subject" />
              <View style={styles.cardList}>
                {progress.subject_performance.map((sp, idx) => {
                  const pct = Math.min(100, Math.max(0, Number(sp.average_percentage) || 0));
                  return (
                    <View key={sp.subject_name} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.rowTitle}>{sp.subject_name}</Text>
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
            </>
          ) : null}

          <MobileSectionHeader title="Report cards" count={progress.published_results.length} />

          {progress.published_results.length === 0 ? (
            <MobileEmptyCard
              icon="ribbon-outline"
              heading="No published results yet"
              body="Results appear here once reviewed and released by your teachers."
            />
          ) : (
            <View style={styles.cardList}>
              {progress.published_results.map((r, idx) => (
                <TouchableOpacity
                  key={r.id}
                  activeOpacity={0.72}
                  onPress={() => setSelectedResult(r)}
                  style={[styles.row, idx > 0 ? styles.rowDivider : null]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.subjTag}>{r.subject_name}</Text>
                    <MobileStatusPill
                      label={
                        r.grade_label
                          ? `${r.grade_label} · ${formatFriendlyStatus(r.outcome)}`
                          : formatFriendlyStatus(r.outcome)
                      }
                      tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "success" : "warning"}
                    />
                  </View>
                  <Text style={styles.rowTitle}>{r.exam_title}</Text>
                  <View style={styles.rowBetween}>
                    <Text style={styles.scoreLine}>
                      {r.obtained_marks ?? "—"} / {r.max_marks} ({r.percentage ?? "—"}%)
                    </Text>
                    <Text style={styles.tapHint}>View report →</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </>
      ) : (
        <MobileEmptyCard
          icon="ribbon-outline"
          heading="Loading results"
          body="Fetching your published grades..."
        />
      )}

      <MobileDetailSheet
        visible={Boolean(selectedResult)}
        title={selectedResult?.exam_title || "Report card"}
        subtitle={
          selectedResult
            ? `${selectedResult.subject_name} · ${formatFullDate(selectedResult.published_at)}`
            : undefined
        }
        onClose={() => setSelectedResult(null)}
      >
        {selectedResult ? (
          <>
            <View style={styles.sheetScoreBox}>
              <Text style={styles.sheetBigScore}>
                {selectedResult.obtained_marks ?? "—"}
                <Text style={styles.sheetMaxScore}> / {selectedResult.max_marks}</Text>
              </Text>
              <View style={styles.sheetMetaRow}>
                {selectedResult.percentage ? (
                  <Text style={styles.sheetPct}>{selectedResult.percentage}%</Text>
                ) : null}
                {selectedResult.grade_label ? (
                  <MobileStatusPill label={`Grade ${selectedResult.grade_label}`} tone="primary" />
                ) : null}
                <MobileStatusPill
                  label={formatFriendlyStatus(selectedResult.outcome)}
                  tone={
                    selectedResult.outcome === "PASSED" || selectedResult.outcome === "PASS"
                      ? "success"
                      : "live"
                  }
                />
              </View>
            </View>

            {selectedResult.approved_feedback ? (
              <View style={styles.sheetFeedbackBox}>
                <Text style={styles.sheetFeedbackLabel}>Teacher feedback</Text>
                <Text style={styles.sheetFeedbackText}>{selectedResult.approved_feedback}</Text>
              </View>
            ) : null}
          </>
        ) : null}
      </MobileDetailSheet>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.liveSoft,
    borderRadius: 12,
    padding: 12,
  },
  errText: { flex: 1, color: theme.live, fontSize: 13 },

  summaryCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    paddingVertical: 18,
  },
  metricCell: { flex: 1, alignItems: "center", gap: 3 },
  metricValue: { fontSize: 20, fontWeight: "800", color: theme.ink },
  metricLabel: { fontSize: 12, color: theme.inkMuted },
  metricDiv: { width: 1, height: 30, backgroundColor: theme.border },

  cardList: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 16, gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink, lineHeight: 21 },
  subjTag: { fontSize: 12.5, fontWeight: "600", color: theme.primary },
  subjPct: { fontSize: 15, fontWeight: "800", color: theme.primary },
  track: { height: 7, backgroundColor: theme.surfaceMuted, borderRadius: 4, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4 },
  scoreLine: { fontSize: 14, fontWeight: "600", color: theme.ink },
  tapHint: { fontSize: 12.5, fontWeight: "600", color: theme.primary },

  sheetScoreBox: {
    backgroundColor: theme.bg,
    borderRadius: 16,
    padding: 18,
    alignItems: "center",
    gap: 10,
  },
  sheetBigScore: { fontSize: 34, fontWeight: "800", color: theme.ink, letterSpacing: -0.6 },
  sheetMaxScore: { fontSize: 18, fontWeight: "500", color: theme.inkMuted },
  sheetMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  sheetPct: { fontSize: 16, fontWeight: "700", color: theme.primary },
  sheetFeedbackBox: {
    backgroundColor: theme.primarySoft,
    borderRadius: 14,
    padding: 14,
    gap: 5,
  },
  sheetFeedbackLabel: { fontSize: 12.5, fontWeight: "700", color: theme.primary },
  sheetFeedbackText: { fontSize: 14, color: theme.ink, lineHeight: 21 },
});
