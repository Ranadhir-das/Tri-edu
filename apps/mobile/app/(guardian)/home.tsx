import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { useAppUpdate } from "../../src/updates/AppUpdateContext";
import {
  MobileAcademicProgress,
  MobileAttendanceHistory,
  MobileFeeLedgerPayload,
  MobileInboxPayload,
  MobileSessionRow,
  MobileWardHomeworkRow,
} from "../../src/api/client";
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
  formatMoney,
  formatShortDate,
  formatShortTime,
  getFirstName,
  getInitials,
  getTimeGreeting,
} from "../../src/utils/formatters";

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
  const { updateAvailable, latestRelease, openUpdateModal } = useAppUpdate();

  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [progress, setProgress] = useState<MobileAcademicProgress | null>(null);
  const [homework, setHomework] = useState<MobileWardHomeworkRow[]>([]);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [openNotice, setOpenNotice] = useState<MobileInboxPayload["notifications"][number] | null>(null);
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
      if (selectedWardId) await loadWardData(selectedWardId);
    } finally {
      setRefreshing(false);
    }
  }, [refreshWardsAndInboxCount, selectedWardId, loadWardData]);

  useEffect(() => {
    void loadWardData(selectedWardId);
  }, [selectedWardId, loadWardData]);

  const handleOpenNotice = async (item: MobileInboxPayload["notifications"][number]) => {
    setOpenNotice(item);
    if (!item.is_read && client) {
      await client.markInboxRead(item.id).catch(() => undefined);
      setInbox((prev) => {
        if (!prev) return prev;
        const next = prev.notifications.map((n) => (n.id === item.id ? { ...n, is_read: true } : n));
        const unread = next.filter((n) => !n.is_read).length;
        setUnreadNoticeCount(unread);
        return { unread_count: unread, notifications: next };
      });
    }
  };

  const pendingHomework = homework.filter((h) => {
    const st = (h.completion_status || h.submission_status || "").toUpperCase();
    return st === "NOT_SUBMITTED" || st === "OVERDUE" || h.is_late;
  });

  const childName = cleanDisplayName(
    progress?.student_profile?.full_name || selectedWard?.student_name,
    "Student",
  );
  const primaryBatch = progress?.student_profile?.batches?.[0];
  const dueAmount = Number(fees?.summary?.outstanding_balance || 0);
  const unreadCount = inbox?.unread_count ?? 0;

  return (
    <MobileScreenShell
      title={`${getTimeGreeting()}, ${getFirstName(me?.user.full_name, "Parent")}`}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu Parent"}
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={handleRefresh}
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
      {updateAvailable && latestRelease ? (
        <TouchableOpacity activeOpacity={0.82} onPress={openUpdateModal} style={styles.updateBar}>
          <Ionicons name="cloud-download" size={18} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.updateTitle}>Update v{latestRelease.latest_version} available</Text>
            <Text style={styles.updateSub}>Tap to install directly inside the app</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.primary} />
        </TouchableOpacity>
      ) : null}

      {wards.length === 0 ? (
        <MobileEmptyCard
          icon="people-outline"
          heading="No linked student yet"
          body="Once your institute verifies your parent link, attendance, exam marks, and fees will appear here."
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
                      {cleanDisplayName(w.student_name)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Calm Student Banner */}
          {selectedWard ? (
            <View style={styles.studentCard}>
              <View style={styles.studentAvatar}>
                <Text style={styles.studentAvatarText}>{getInitials(childName, "S")}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.studentName} numberOfLines={1}>
                  {childName}
                </Text>
                <Text style={styles.studentMeta} numberOfLines={1}>
                  {[
                    primaryBatch?.name,
                    progress?.student_profile?.admission_number,
                  ]
                    .filter(Boolean)
                    .join(" · ") || `${formatFriendlyStatus(selectedWard.relationship_type)} · Verified`}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Balanced 2x2 Interactive Summary Grid */}
          <View style={styles.kpiRows}>
            <View style={styles.kpiRow}>
              <TouchableOpacity
                activeOpacity={0.75}
                style={styles.kpiCard}
                onPress={() => router.push("/(guardian)/attendance")}
              >
                <View style={[styles.kpiIcon, { backgroundColor: theme.primarySoft }]}>
                  <Ionicons name="calendar" size={18} color={theme.primary} />
                </View>
                <Text style={styles.kpiValue}>
                  {att?.summary.attendance_percentage !== null && att?.summary.attendance_percentage !== undefined
                    ? `${att.summary.attendance_percentage}%`
                    : "—"}
                </Text>
                <Text style={styles.kpiLabel}>Attendance</Text>
                <Text style={styles.kpiHint}>
                  {att ? `${att.summary.present} present` : "No classes yet"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                style={styles.kpiCard}
                onPress={() => router.push("/(guardian)/progress")}
              >
                <View style={[styles.kpiIcon, { backgroundColor: theme.successSoft }]}>
                  <Ionicons name="ribbon" size={18} color={theme.success} />
                </View>
                <Text style={styles.kpiValue}>
                  {progress?.average_percentage ? `${progress.average_percentage}%` : "—"}
                </Text>
                <Text style={styles.kpiLabel}>Exam average</Text>
                <Text style={styles.kpiHint}>
                  {progress ? `${progress.assessment_count} graded` : "No results yet"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.kpiRow}>
              <TouchableOpacity
                activeOpacity={0.75}
                style={styles.kpiCard}
                onPress={() => router.push("/(guardian)/fees")}
              >
                <View style={[styles.kpiIcon, { backgroundColor: theme.warningSoft }]}>
                  <Ionicons name="wallet" size={18} color={theme.warning} />
                </View>
                <Text style={styles.kpiValue}>
                  {fees?.summary
                    ? dueAmount > 0
                      ? formatMoney(dueAmount, fees.summary.currency)
                      : "Paid"
                    : "—"}
                </Text>
                <Text style={styles.kpiLabel}>Fees due</Text>
                <Text style={styles.kpiHint}>
                  {fees?.summary
                    ? `${formatMoney(fees.summary.total_paid, fees.summary.currency)} paid`
                    : "No fee plan"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                style={styles.kpiCard}
                onPress={() => router.push("/(guardian)/notices")}
              >
                <View
                  style={[
                    styles.kpiIcon,
                    { backgroundColor: unreadCount > 0 ? theme.liveSoft : theme.surfaceMuted },
                  ]}
                >
                  <Ionicons
                    name="notifications"
                    size={18}
                    color={unreadCount > 0 ? theme.live : theme.inkSecondary}
                  />
                </View>
                <Text style={styles.kpiValue}>
                  {unreadCount > 0 ? `${unreadCount} new` : `${inbox?.notifications.length ?? 0}`}
                </Text>
                <Text style={styles.kpiLabel}>Notices</Text>
                <Text style={styles.kpiHint}>{unreadCount > 0 ? "Tap to read" : "All caught up"}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Latest Notices — Tappable to Read Immediately */}
          {inbox && inbox.notifications.length > 0 ? (
            <>
              <MobileSectionHeader
                title="Recent notices"
                actionLabel="See all"
                onAction={() => router.push("/(guardian)/notices")}
              />
              <View style={styles.cardList}>
                {inbox.notifications.slice(0, 2).map((n, idx) => (
                  <TouchableOpacity
                    key={n.id}
                    activeOpacity={0.72}
                    onPress={() => handleOpenNotice(n)}
                    style={[styles.listRow, idx > 0 ? styles.rowDivider : null]}
                  >
                    <View style={styles.rowTop}>
                      <View style={styles.titleRow}>
                        {!n.is_read ? <View style={styles.unreadDot} /> : null}
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {n.title}
                        </Text>
                      </View>
                      <Text style={styles.rowDate}>{formatShortDate(n.created_at)}</Text>
                    </View>
                    <Text style={styles.rowBody} numberOfLines={2}>
                      {n.body}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          {/* Pending Homework (only if action needed) */}
          {pendingHomework.length > 0 ? (
            <>
              <MobileSectionHeader
                title="Homework due"
                count={pendingHomework.length}
                actionLabel="View all"
                onAction={() => router.push("/(guardian)/progress")}
              />
              <View style={styles.cardList}>
                {pendingHomework.slice(0, 2).map((h, idx) => (
                  <TouchableOpacity
                    key={h.assignment_id || idx}
                    activeOpacity={0.72}
                    onPress={() => router.push("/(guardian)/progress")}
                    style={[styles.listRow, idx > 0 ? styles.rowDivider : null]}
                  >
                    <View style={styles.rowTop}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {h.title || h.assignment_title}
                      </Text>
                      <MobileStatusPill
                        label={h.is_late ? "Late" : `Due ${formatShortDate(h.due_at)}`}
                        tone={h.is_late ? "live" : "warning"}
                      />
                    </View>
                    <Text style={styles.rowBody}>{h.subject_name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          {/* Upcoming Classes */}
          <MobileSectionHeader title="Class schedule" count={sessions.length} />
          {sessions.length === 0 ? (
            <MobileEmptyCard
              icon="calendar-outline"
              heading="No upcoming classes"
              body="Scheduled classes for your child will show here."
            />
          ) : (
            <View style={styles.cardList}>
              {sessions.slice(0, 3).map((s, idx) => (
                <View key={s.id} style={[styles.scheduleRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={styles.timeBox}>
                    <Text style={styles.timeText}>{formatShortTime(s.scheduled_start_at)}</Text>
                    <Text style={styles.dateText}>{formatShortDate(s.scheduled_start_at)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {s.subject_name}
                    </Text>
                    <Text style={styles.rowBody} numberOfLines={1}>
                      {cleanDisplayName(s.teacher_name)} · {s.classroom_name || formatFriendlyStatus(s.teaching_mode)}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={formatFriendlyStatus(s.status)}
                    tone={s.status === "STARTED" ? "live" : s.status === "COMPLETED" ? "success" : "neutral"}
                  />
                </View>
              ))}
            </View>
          )}
        </>
      )}

      <MobileDetailSheet
        visible={Boolean(openNotice)}
        title={openNotice?.title || "Notice"}
        subtitle={
          openNotice
            ? `${formatFriendlyStatus(openNotice.category)} · ${formatFullDate(openNotice.created_at)}`
            : undefined
        }
        onClose={() => setOpenNotice(null)}
      >
        <Text style={styles.sheetBody}>{openNotice?.body}</Text>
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
  updateBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.primarySoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  updateTitle: { fontSize: 14, fontWeight: "700", color: theme.primary },
  updateSub: { fontSize: 12.5, color: theme.inkSecondary, marginTop: 1 },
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
  studentCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
  },
  studentAvatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  studentAvatarText: { fontSize: 15, fontWeight: "800", color: theme.primary },
  studentName: { fontSize: 16.5, fontWeight: "700", color: theme.ink },
  studentMeta: { fontSize: 13, color: theme.inkSecondary },
  kpiRows: { gap: 12 },
  kpiRow: { flexDirection: "row", gap: 12 },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    gap: 5,
    borderWidth: 1,
    borderColor: theme.border,
  },
  kpiIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  kpiValue: { fontSize: 21, fontWeight: "800", color: theme.ink, letterSpacing: -0.4 },
  kpiLabel: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  kpiHint: { fontSize: 12, color: theme.inkMuted },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  listRow: { padding: 16, gap: 5 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 7, flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary },
  rowTitle: { fontSize: 15, fontWeight: "700", color: theme.ink, flexShrink: 1 },
  rowDate: { fontSize: 12, color: theme.inkMuted, fontWeight: "500" },
  rowBody: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 19 },
  scheduleRow: { flexDirection: "row", alignItems: "center", padding: 15, gap: 12 },
  timeBox: {
    width: 66,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: theme.bg,
    alignItems: "center",
  },
  timeText: { fontSize: 12.5, fontWeight: "700", color: theme.ink },
  dateText: { fontSize: 11.5, color: theme.inkMuted, marginTop: 1 },
  sheetBody: { fontSize: 15, color: theme.inkSecondary, lineHeight: 23 },
});
