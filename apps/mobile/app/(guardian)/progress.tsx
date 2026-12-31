import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  MobileAcademicProgress,
  MobileApiError,
  MobileWardHomeworkRow,
} from "../../src/api/client";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import {
  MobileDetailSheet,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatFullDate,
  formatShortDate,
  formatShortTime,
  getInitials,
} from "../../src/utils/formatters";

type SubTab = "MARKS" | "SCHEDULE" | "HOMEWORK";
type PublishedResultItem = MobileAcademicProgress["published_results"][number];

export default function GuardianProgressScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWard, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } =
    useGuardianWards();
  const [subTab, setSubTab] = useState<SubTab>("MARKS");
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [homework, setHomework] = useState<MobileWardHomeworkRow[]>([]);
  const [selectedResult, setSelectedResult] = useState<PublishedResultItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadWard = useCallback(
    async (wardId: string) => {
      if (!client || !wardId) {
        setProgress(null);
        setHomework([]);
        return;
      }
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

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshWardsAndInboxCount();
      if (selectedWardId) await loadWard(selectedWardId);
    } finally {
      setRefreshing(false);
    }
  }, [refreshWardsAndInboxCount, selectedWardId, loadWard]);

  useEffect(() => {
    void loadWard(selectedWardId);
  }, [selectedWardId, loadWard]);

  const examSchedule = progress?.exam_schedule || [];

  return (
    <MobileScreenShell
      title="Exams & Marks"
      subtitle={selectedWard ? cleanDisplayName(selectedWard.student_name) : "Academic progress"}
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
      {error ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={16} color={theme.live} />
          <Text style={styles.errText}>{error}</Text>
        </View>
      ) : null}

      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="school-outline"
          heading="No linked student"
          body="Published marks, exam dates, and homework appear here once your link is verified."
        />
      ) : (
        <>
          {wards.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {wards.map((w) => {
                const active = selectedWardId === w.student_membership_id;
                return (
                  <TouchableOpacity
                    key={w.student_membership_id}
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

          {progress ? (
            <>
              {/* Clean Segmented Switch */}
              <View style={styles.segmentWrap}>
                {(
                  [
                    { id: "MARKS", label: "Marks" },
                    { id: "SCHEDULE", label: "Schedule" },
                    { id: "HOMEWORK", label: "Homework" },
                  ] as const
                ).map((t) => {
                  const active = subTab === t.id;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => setSubTab(t.id)}
                      style={[styles.segmentBtn, active ? styles.segmentBtnActive : null]}
                    >
                      <Text style={[styles.segmentText, active ? styles.segmentTextActive : null]}>
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {subTab === "MARKS" ? (
                <>
                  <View style={styles.summaryCard}>
                    <View style={styles.summaryCell}>
                      <Text style={[styles.summaryVal, { color: theme.primary }]}>
                        {progress.average_percentage !== null ? `${progress.average_percentage}%` : "—"}
                      </Text>
                      <Text style={styles.summaryLbl}>Average</Text>
                    </View>
                    <View style={styles.divider} />
                    <View style={styles.summaryCell}>
                      <Text style={styles.summaryVal}>{progress.assessment_count}</Text>
                      <Text style={styles.summaryLbl}>Exams</Text>
                    </View>
                    <View style={styles.divider} />
                    <View style={styles.summaryCell}>
                      <Text style={styles.summaryVal}>
                        {progress.homework_summary.submitted}/{progress.homework_summary.total}
                      </Text>
                      <Text style={styles.summaryLbl}>Homework</Text>
                    </View>
                  </View>

                  {progress.subject_performance.length > 0 ? (
                    <>
                      <MobileSectionHeader title="By subject" />
                      <View style={styles.cardList}>
                        {progress.subject_performance.map((sp, idx) => {
                          const pctNum = Math.min(100, Math.max(0, Number(sp.average_percentage) || 0));
                          return (
                            <View key={sp.subject_name} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                              <View style={styles.rowBetween}>
                                <Text style={styles.title}>{sp.subject_name}</Text>
                                <Text style={styles.pctBold}>{sp.average_percentage}%</Text>
                              </View>
                              <View style={styles.barTrack}>
                                <View style={[styles.barFill, { width: `${pctNum}%` }]} />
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
                      icon="document-text-outline"
                      heading="No published results yet"
                      body="Official graded results appear here once released by teachers."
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
                            <Text style={styles.subj}>{r.subject_name}</Text>
                            <MobileStatusPill
                              label={r.grade_label ? `${r.grade_label} · ${formatFriendlyStatus(r.outcome)}` : formatFriendlyStatus(r.outcome)}
                              tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "success" : "live"}
                            />
                          </View>
                          <Text style={styles.title}>{r.exam_title}</Text>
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
              ) : null}

              {subTab === "SCHEDULE" ? (
                <>
                  <MobileSectionHeader title="Exam schedule" count={examSchedule.length} />
                  {examSchedule.length === 0 ? (
                    <MobileEmptyCard
                      icon="calendar-outline"
                      heading="No exams scheduled"
                      body="Upcoming and active tests for your child's batch appear here."
                    />
                  ) : (
                    <View style={styles.cardList}>
                      {examSchedule.map((ex, idx) => (
                        <View key={ex.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.subj}>
                              {ex.subject_name} · {formatFriendlyStatus(ex.exam_type)}
                            </Text>
                            <MobileStatusPill
                              label={formatFriendlyStatus(ex.window_state)}
                              tone={
                                ex.window_state === "OPEN"
                                  ? "live"
                                  : ex.window_state === "UPCOMING"
                                    ? "primary"
                                    : "neutral"
                              }
                            />
                          </View>
                          <Text style={styles.title}>{ex.title}</Text>
                          <Text style={styles.meta}>
                            {formatShortDate(ex.opens_at)}, {formatShortTime(ex.opens_at)} · {ex.duration_minutes} min · {ex.max_marks} marks
                          </Text>
                          <Text style={styles.metaMuted}>
                            Status: {formatFriendlyStatus(ex.student_attempt_status)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : null}

              {subTab === "HOMEWORK" ? (
                <>
                  <MobileSectionHeader title="Homework" count={homework.length} />
                  {homework.length === 0 ? (
                    <MobileEmptyCard
                      icon="create-outline"
                      heading="No homework assigned"
                      body="Homework tasks, due dates, and teacher feedback will show here."
                    />
                  ) : (
                    <View style={styles.cardList}>
                      {homework.map((h, idx) => {
                        const title = h.title || h.assignment_title || "Assignment";
                        const st = (h.completion_status || h.submission_status || "PENDING").toUpperCase();
                        return (
                          <View
                            key={h.assignment_id || `${title}-${idx}`}
                            style={[styles.row, idx > 0 ? styles.rowDivider : null]}
                          >
                            <View style={styles.rowBetween}>
                              <Text style={styles.subj}>{h.subject_name}</Text>
                              <MobileStatusPill
                                label={h.is_late ? "Late" : formatFriendlyStatus(st)}
                                tone={
                                  h.is_late
                                    ? "live"
                                    : st === "GRADED" || st === "SUBMITTED"
                                      ? "success"
                                      : "warning"
                                }
                              />
                            </View>
                            <Text style={styles.title}>{title}</Text>
                            <Text style={styles.meta}>
                              Due {formatFullDate(h.due_at)}
                              {h.published_marks && h.max_marks
                                ? ` · Score ${h.published_marks}/${h.max_marks}`
                                : ""}
                            </Text>
                            {h.published_feedback ? (
                              <Text style={styles.feedbackInline}>{h.published_feedback}</Text>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </>
              ) : null}
            </>
          ) : null}
        </>
      )}

      {/* Interactive Report Card Sheet */}
      <MobileDetailSheet
        visible={Boolean(selectedResult)}
        title={selectedResult?.exam_title || "Report card"}
        subtitle={selectedResult ? `${selectedResult.subject_name} · ${formatFullDate(selectedResult.published_at)}` : undefined}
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
                  tone={selectedResult.outcome === "PASSED" || selectedResult.outcome === "PASS" ? "success" : "live"}
                />
              </View>
            </View>

            {selectedResult.approved_feedback ? (
              <View style={styles.sheetFeedbackBox}>
                <Text style={styles.sheetFeedbackLabel}>Teacher feedback</Text>
                <Text style={styles.sheetFeedbackText}>{selectedResult.approved_feedback}</Text>
              </View>
            ) : null}

            {selectedResult.revision_count > 0 ? (
              <Text style={styles.metaMuted}>
                Updated after re-evaluation ({selectedResult.revision_count} revision)
              </Text>
            ) : null}
          </>
        ) : null}
      </MobileDetailSheet>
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
  errBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.liveSoft,
    borderRadius: 12,
    padding: 12,
  },
  errText: { flex: 1, color: theme.live, fontSize: 13 },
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
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: theme.surfaceMuted,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 38,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: { backgroundColor: theme.surface },
  segmentText: { fontSize: 13.5, fontWeight: "600", color: theme.inkSecondary },
  segmentTextActive: { color: theme.ink, fontWeight: "700" },
  summaryCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderRadius: 16,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: theme.border,
  },
  summaryCell: { flex: 1, alignItems: "center", gap: 3 },
  summaryVal: { fontSize: 20, fontWeight: "800", color: theme.ink },
  summaryLbl: { fontSize: 12, color: theme.inkMuted },
  divider: { width: 1, height: 30, backgroundColor: theme.border },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 16, gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  subj: { fontSize: 12.5, fontWeight: "600", color: theme.primary },
  title: { fontSize: 15.5, fontWeight: "700", color: theme.ink, lineHeight: 21 },
  pctBold: { fontSize: 15, fontWeight: "800", color: theme.primary },
  barTrack: { height: 7, borderRadius: 4, backgroundColor: theme.surfaceMuted, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 4, backgroundColor: theme.primary },
  scoreLine: { fontSize: 14, fontWeight: "600", color: theme.ink },
  tapHint: { fontSize: 12.5, fontWeight: "600", color: theme.primary },
  meta: { fontSize: 13, color: theme.inkSecondary, lineHeight: 18 },
  metaMuted: { fontSize: 12.5, color: theme.inkMuted },
  feedbackInline: { fontSize: 13, color: theme.success, lineHeight: 19, marginTop: 2 },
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
    backgroundColor: theme.successSoft,
    borderRadius: 14,
    padding: 14,
    gap: 5,
  },
  sheetFeedbackLabel: { fontSize: 12.5, fontWeight: "700", color: theme.success },
  sheetFeedbackText: { fontSize: 14, color: theme.ink, lineHeight: 21 },
});
