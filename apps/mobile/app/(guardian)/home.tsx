import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import {
  MobileAcademicProgress,
  MobileAttendanceHistory,
  MobileFeeLedgerPayload,
  MobileInboxPayload,
  MobileSessionRow,
  MobileWardHomeworkRow,
} from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

function formatMoney(amountStr: string | undefined, currency = "INR"): string {
  const n = Number(amountStr || 0);
  if (!Number.isFinite(n)) return `${currency} ${amountStr || "0"}`;
  const prefix = currency === "INR" ? "₹" : `${currency} `;
  return `${prefix}${Math.round(n).toLocaleString("en-IN")}`;
}

export default function GuardianHomeScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const {
    wards,
    selectedWard,
    selectedWardId,
    setSelectedWardId,
    setUnreadNoticeCount,
    refreshWardsAndInboxCount,
  } = useGuardianWards();

  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [homework, setHomework] = useState<MobileWardHomeworkRow[]>([]);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadWardData = useCallback(
    async (wardId: string) => {
      if (!client) return;
      const inb = await client.getInbox().catch(() => ({ unread_count: 0, notifications: [] }));
      setInbox(inb);
      setUnreadNoticeCount(inb.unread_count ?? 0);

      if (!wardId) {
        setSessions([]);
        setAtt(null);
        setProgress(null);
        setHomework([]);
        setFees(null);
        return;
      }

      const [sess, a, prog, hw, f] = await Promise.all([
        client.getSessions(wardId).catch(() => [] as MobileSessionRow[]),
        client.getWardAttendance(wardId).catch(() => null),
        client.getWardProgress(wardId).catch(() => null),
        client.getWardHomework(wardId).catch(() => [] as MobileWardHomeworkRow[]),
        client.getWardFees(wardId).catch(() => null),
      ]);
      setSessions(sess);
      setAtt(a);
      setProgress(prog);
      setHomework(hw);
      setFees(f);
    },
    [client, setUnreadNoticeCount],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshWardsAndInboxCount();
      if (selectedWardId) {
        await loadWardData(selectedWardId);
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshWardsAndInboxCount, selectedWardId, loadWardData]);

  useEffect(() => {
    void loadWardData(selectedWardId);
  }, [selectedWardId, loadWardData]);

  const pendingHomework = homework.filter((h) => {
    const st = (h.completion_status || h.submission_status || "").toUpperCase();
    return st === "NOT_SUBMITTED" || st === "OVERDUE" || h.is_late;
  });

  const primaryBatch = progress?.student_profile?.batches?.[0];
  const admissionNo = progress?.student_profile?.admission_number || att?.records?.[0]?.admission_number;
  const branchName = progress?.student_profile?.branch_name;

  return (
    <MobileScreenShell
      title={me?.user.full_name || "Parent Home"}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu Parent"}
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={handleRefresh}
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
      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="people"
          gateLabel="Parent Portal"
          heading="No linked students yet"
          body="Institute staff must verify your guardian relationship before student attendance, marks, and fees appear."
        />
      ) : (
        <>
          {wards.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {wards.map((w) => {
                const active = selectedWardId === w.student_membership_id;
                return (
                  <TouchableOpacity
                    key={w.id}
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

          {/* Verified Student Identity Card */}
          {selectedWard ? (
            <View style={styles.studentCard}>
              <View style={styles.studentTop}>
                <View style={styles.avatar}>
                  <Ionicons name="school" size={18} color={theme.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.studentName} numberOfLines={1}>
                    {progress?.student_profile?.full_name || selectedWard.student_name}
                  </Text>
                  <Text style={styles.studentMeta} numberOfLines={1}>
                    {[
                      admissionNo,
                      primaryBatch ? primaryBatch.name : null,
                      branchName ? `${branchName} Branch` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || `${selectedWard.relationship_type} · Verified Ward`}
                  </Text>
                </View>
                <MobileStatusPill label="Verified" tone="success" />
              </View>
              {primaryBatch?.course_name ? (
                <View style={styles.courseRow}>
                  <Ionicons name="book" size={13} color={theme.inkMuted} />
                  <Text style={styles.courseText}>
                    {primaryBatch.course_name} · Relationship: {selectedWard.relationship_type}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* 4-Tile Operational Overview (Real Live Backend Values) */}
          <View style={styles.kpiGrid}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.kpiTile}
              onPress={() => router.push("/(guardian)/attendance")}
            >
              <View style={styles.kpiHead}>
                <Ionicons name="calendar" size={15} color={theme.primary} />
                <Text style={styles.kpiLabel}>Attendance</Text>
              </View>
              <Text style={[styles.kpiVal, { color: theme.primary }]}>
                {att?.summary.attendance_percentage !== null && att?.summary.attendance_percentage !== undefined
                  ? `${att.summary.attendance_percentage}%`
                  : "—"}
              </Text>
              <Text style={styles.kpiSub}>
                {att ? `${att.summary.present} present · ${att.summary.absent} absent` : "No classes yet"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.kpiTile}
              onPress={() => router.push("/(guardian)/progress")}
            >
              <View style={styles.kpiHead}>
                <Ionicons name="school" size={15} color={theme.success} />
                <Text style={styles.kpiLabel}>Exam Avg</Text>
              </View>
              <Text style={[styles.kpiVal, { color: theme.success }]}>
                {progress?.average_percentage ? `${progress.average_percentage}%` : "—"}
              </Text>
              <Text style={styles.kpiSub}>
                {progress ? `${progress.assessment_count} graded · ${progress.homework_summary.submitted}/${progress.homework_summary.total} HW` : "No results yet"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.kpiTile}
              onPress={() => router.push("/(guardian)/fees")}
            >
              <View style={styles.kpiHead}>
                <Ionicons name="wallet" size={15} color={theme.warning} />
                <Text style={styles.kpiLabel}>Fee Balance</Text>
              </View>
              <Text
                style={[
                  styles.kpiVal,
                  {
                    color:
                      Number(fees?.summary?.outstanding_balance || 0) > 0 ? theme.warning : theme.success,
                  },
                ]}
              >
                {fees?.summary
                  ? Number(fees.summary.outstanding_balance) > 0
                    ? formatMoney(fees.summary.outstanding_balance, fees.summary.currency)
                    : "Paid"
                  : "—"}
              </Text>
              <Text style={styles.kpiSub}>
                {fees?.summary
                  ? `Paid ${formatMoney(fees.summary.total_paid, fees.summary.currency)}`
                  : "No fee plan"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.kpiTile}
              onPress={() => router.push("/(guardian)/notices")}
            >
              <View style={styles.kpiHead}>
                <Ionicons name="notifications" size={15} color={(inbox?.unread_count ?? 0) > 0 ? theme.live : theme.inkSecondary} />
                <Text style={styles.kpiLabel}>Notices</Text>
              </View>
              <Text style={[styles.kpiVal, (inbox?.unread_count ?? 0) > 0 ? { color: theme.live } : null]}>
                {inbox ? (inbox.unread_count > 0 ? `${inbox.unread_count} New` : `${inbox.notifications.length}`) : "—"}
              </Text>
              <Text style={styles.kpiSub}>
                {inbox && inbox.unread_count > 0 ? "Unread alerts" : "All caught up"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Latest Institute Notices Preview */}
          <MobileSectionHeader
            title="Latest Notices"
            count={inbox?.notifications.length ?? 0}
            actionLabel="All notices"
            onAction={() => router.push("/(guardian)/notices")}
          />
          {!inbox || inbox.notifications.length === 0 ? (
            <MobileEmptyCard
              icon="notifications"
              gateLabel="Notices"
              heading="No notices yet"
              body="Announcements, exam alerts, absence updates, and fee notices appear here."
            />
          ) : (
            <View style={styles.listGroup}>
              {inbox.notifications.slice(0, 2).map((n, idx) => (
                <TouchableOpacity
                  key={n.id}
                  activeOpacity={0.75}
                  onPress={() => router.push("/(guardian)/notices")}
                  style={[styles.row, idx > 0 ? styles.rowDivider : null]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.titleWithDot}>
                      {!n.is_read ? <View style={styles.unreadDot} /> : null}
                      <Text style={styles.title} numberOfLines={1}>
                        {n.title}
                      </Text>
                    </View>
                    <MobileStatusPill label={n.category} tone={n.is_read ? "neutral" : "primary"} />
                  </View>
                  <Text style={styles.meta} numberOfLines={2}>
                    {n.body}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Pending Homework Highlights */}
          {pendingHomework.length > 0 ? (
            <>
              <MobileSectionHeader
                title="Pending Homework"
                count={pendingHomework.length}
                actionLabel="View all"
                onAction={() => router.push("/(guardian)/progress")}
              />
              <View style={styles.listGroup}>
                {pendingHomework.slice(0, 2).map((h, idx) => (
                  <View
                    key={h.assignment_id || `${h.title || h.assignment_title}-${idx}`}
                    style={[styles.row, idx > 0 ? styles.rowDivider : null]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.subj}>{h.subject_name}</Text>
                      <MobileStatusPill
                        label={h.is_late ? "LATE" : "PENDING"}
                        tone={h.is_late ? "live" : "warning"}
                      />
                    </View>
                    <Text style={styles.title}>{h.title || h.assignment_title}</Text>
                    <Text style={styles.meta}>
                      Due {new Date(h.due_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* Class Timetable */}
          <MobileSectionHeader title="Class Schedule" count={sessions.length} />
          {sessions.length === 0 ? (
            <MobileEmptyCard
              icon="calendar"
              gateLabel="Timetable"
              heading="No upcoming classes"
              body="Scheduled classes for the selected student appear here."
            />
          ) : (
            <View style={styles.listGroup}>
              {sessions.slice(0, 5).map((s, idx) => (
                <View key={s.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>{s.subject_name}</Text>
                    <MobileStatusPill
                      label={s.status}
                      tone={s.status === "STARTED" ? "live" : s.status === "COMPLETED" ? "success" : "neutral"}
                    />
                  </View>
                  {s.topic ? (
                    <Text style={styles.topicText} numberOfLines={1}>
                      {s.topic}
                    </Text>
                  ) : null}
                  <Text style={styles.meta}>
                    {s.batch_name} · {s.teacher_name}
                  </Text>
                  <Text style={styles.metaMuted}>
                    {new Date(s.scheduled_start_at).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · {s.classroom_name || s.teaching_mode}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  profileBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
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
  chipText: { fontSize: 12.5, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  studentCard: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 13,
    gap: 10,
  },
  studentTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  studentName: { fontSize: 15, fontWeight: "700", color: theme.ink },
  studentMeta: { fontSize: 12, color: theme.inkSecondary, marginTop: 1 },
  courseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: theme.borderLight,
    paddingTop: 8,
  },
  courseText: { fontSize: 11.5, color: theme.inkMuted, flex: 1 },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  kpiTile: {
    width: "48.3%",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  kpiHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  kpiLabel: { fontSize: 11.5, fontWeight: "600", color: theme.inkSecondary },
  kpiVal: { fontSize: 18, fontWeight: "800", color: theme.ink, marginTop: 2 },
  kpiSub: { fontSize: 11, color: theme.inkMuted },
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
  titleWithDot: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.primary },
  subj: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
  title: { fontSize: 13.5, fontWeight: "700", color: theme.ink, flexShrink: 1 },
  topicText: { fontSize: 12.5, fontWeight: "500", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary, lineHeight: 17 },
  metaMuted: { fontSize: 11.5, color: theme.inkMuted },
});
