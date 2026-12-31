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
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

type SubTab = "MARKS" | "SCHEDULE" | "HOMEWORK";

export default function GuardianProgressScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } = useGuardianWards();
  const [subTab, setSubTab] = useState<SubTab>("MARKS");
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [homework, setHomework] = useState<MobileWardHomeworkRow[]>([]);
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
      subtitle="Published results, exam schedule & homework"
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={onRefresh}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Account and profile"
          onPress={() => router.push("/(guardian)/more")}
          style={styles.profileBtn}
        >
          <Ionicons name="person-circle" size={24} color={theme.inkSecondary} />
        </TouchableOpacity>
      }
    >
      {error ? (
        <View style={styles.errBanner}>
          <Ionicons name="alert-circle" size={15} color={theme.live} />
          <Text style={styles.errText}>{error}</Text>
        </View>
      ) : null}

      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="school"
          gateLabel="Parent Portal"
          heading="No linked students"
          body="Academic marks, exams, and homework appear here once your guardian link is verified."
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
                      {w.student_name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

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
                  <Text style={styles.lbl}>Published</Text>
                </View>
                <View style={styles.div} />
                <View style={styles.cell}>
                  <Text style={styles.val}>
                    {progress.homework_summary.submitted}/{progress.homework_summary.total}
                  </Text>
                  <Text style={styles.lbl}>Homework</Text>
                </View>
              </View>

              {/* Segmented Sub-Tab Control */}
              <View style={styles.segmentWrap}>
                {(
                  [
                    { id: "MARKS", label: `Marks (${progress.published_results.length})` },
                    { id: "SCHEDULE", label: `Exams (${examSchedule.length})` },
                    { id: "HOMEWORK", label: `Homework (${homework.length})` },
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
                  {progress.subject_performance.length > 0 ? (
                    <>
                      <MobileSectionHeader
                        title="Subject-Wise Performance"
                        count={progress.subject_performance.length}
                      />
                      <View style={styles.listGroup}>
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
                              <Text style={styles.metaMuted}>
                                Based on {sp.assessment_count} published{" "}
                                {sp.assessment_count === 1 ? "assessment" : "assessments"}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </>
                  ) : null}

                  <MobileSectionHeader title="Published Report Cards" count={progress.published_results.length} />
                  {progress.published_results.length === 0 ? (
                    <MobileEmptyCard
                      icon="document-text"
                      gateLabel="Results"
                      heading="No published results yet"
                      body="Official graded exam results appear here once published by your institute."
                    />
                  ) : (
                    <View style={styles.listGroup}>
                      {progress.published_results.map((r, idx) => (
                        <View key={r.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.subj}>{r.subject_name}</Text>
                            <View style={styles.badgeRow}>
                              {r.grade_label ? (
                                <MobileStatusPill label={`Grade ${r.grade_label}`} tone="primary" />
                              ) : null}
                              <MobileStatusPill
                                label={r.outcome}
                                tone={r.outcome === "PASSED" || r.outcome === "PASS" ? "success" : "live"}
                              />
                            </View>
                          </View>
                          <Text style={styles.title}>{r.exam_title}</Text>
                          <Text style={styles.scoreLine}>
                            Score: {r.obtained_marks ?? "—"} / {r.max_marks}
                            {r.percentage ? `  (${r.percentage}%)` : ""}
                          </Text>
                          {r.published_at ? (
                            <Text style={styles.metaMuted}>
                              Published {new Date(r.published_at).toLocaleDateString()}
                              {r.revision_count > 0 ? ` · Revised (${r.revision_count})` : ""}
                            </Text>
                          ) : null}
                          {r.approved_feedback ? (
                            <View style={styles.feedbackBox}>
                              <Ionicons name="chatbubble-ellipses" size={13} color={theme.success} />
                              <Text style={styles.feedback}>{r.approved_feedback}</Text>
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : null}

              {subTab === "SCHEDULE" ? (
                <>
                  <MobileSectionHeader title="Assigned Exam Schedule" count={examSchedule.length} />
                  {examSchedule.length === 0 ? (
                    <MobileEmptyCard
                      icon="calendar"
                      gateLabel="Exam Schedule"
                      heading="No exams scheduled"
                      body="Published upcoming and active tests for your child's batch appear here."
                    />
                  ) : (
                    <View style={styles.listGroup}>
                      {examSchedule.map((ex, idx) => (
                        <View key={ex.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.subj}>
                              {ex.subject_name} · {ex.exam_type.replace(/_/g, " ")}
                            </Text>
                            <MobileStatusPill
                              label={ex.window_state}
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
                            Opens{" "}
                            {new Date(ex.opens_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            · {ex.duration_minutes} mins · Max {ex.max_marks} marks
                          </Text>
                          <View style={styles.rowBetween}>
                            <Text style={styles.metaMuted}>
                              Closes{" "}
                              {new Date(ex.closes_at).toLocaleString([], {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </Text>
                            <MobileStatusPill
                              label={ex.student_attempt_status.replace(/_/g, " ")}
                              tone={
                                ex.student_attempt_status === "GRADED" ||
                                ex.student_attempt_status === "SUBMITTED"
                                  ? "success"
                                  : "warning"
                              }
                            />
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : null}

              {subTab === "HOMEWORK" ? (
                <>
                  <MobileSectionHeader title="Homework & Assignments" count={homework.length} />
                  {homework.length === 0 ? (
                    <MobileEmptyCard
                      icon="create"
                      gateLabel="Homework"
                      heading="No assignments yet"
                      body="Assigned homework, submission status, and teacher feedback appear here."
                    />
                  ) : (
                    <View style={styles.listGroup}>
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
                              <View style={styles.badgeRow}>
                                {h.is_late ? <MobileStatusPill label="LATE" tone="live" /> : null}
                                <MobileStatusPill
                                  label={st.replace(/_/g, " ")}
                                  tone={
                                    st === "GRADED" || st === "SUBMITTED"
                                      ? "success"
                                      : st === "NOT_SUBMITTED"
                                        ? "warning"
                                        : "neutral"
                                  }
                                />
                              </View>
                            </View>
                            <Text style={styles.title}>{title}</Text>
                            <Text style={styles.metaMuted}>
                              Due {new Date(h.due_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}
                              {h.published_marks && h.max_marks
                                ? ` · Score: ${h.published_marks} / ${h.max_marks}`
                                : h.max_marks
                                  ? ` · Max ${h.max_marks} marks`
                                  : ""}
                            </Text>
                            {h.published_feedback ? (
                              <View style={styles.feedbackBox}>
                                <Ionicons name="chatbubble-ellipses" size={13} color={theme.success} />
                                <Text style={styles.feedback}>{h.published_feedback}</Text>
                              </View>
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
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  profileBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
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
  val: { fontSize: 17, fontWeight: "800", color: theme.ink },
  lbl: { fontSize: 11, color: theme.inkMuted },
  div: { width: 1, height: 26, backgroundColor: theme.border },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: theme.surfaceMuted,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  segmentText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  segmentTextActive: { color: theme.primary, fontWeight: "700" },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 13, gap: 5 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  subj: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  title: { fontSize: 14, fontWeight: "700", color: theme.ink },
  pctBold: { fontSize: 14, fontWeight: "800", color: theme.primary },
  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.surfaceMuted,
    overflow: "hidden",
    marginVertical: 2,
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: theme.primary },
  scoreLine: { fontSize: 13, fontWeight: "600", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
  metaMuted: { fontSize: 11.5, color: theme.inkMuted },
  feedbackBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 8,
    padding: 8,
    marginTop: 3,
  },
  feedback: { flex: 1, fontSize: 12, color: theme.success, lineHeight: 17 },
});
