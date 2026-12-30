import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileInboxPayload, MobileSessionRow } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherTodayScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [workToday, setWorkToday] = useState<{ id: string; check_out_at: string | null } | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [se, inb, wk] = await Promise.all([
        client.getSessions().catch(() => [] as MobileSessionRow[]),
        client.getInbox().catch(() => ({ unread_count: 0, notifications: [] })),
        client.getStaffAttendance().catch(() => []),
      ]);
      setSessions(se);
      setInbox(inb);
      const todayIso = new Date().toISOString().slice(0, 10);
      const match = wk.find((r) => r.work_date === todayIso);
      setWorkToday(match ? { id: match.id, check_out_at: match.check_out_at } : null);
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWorkCheckIn = async () => {
    if (!client || !me?.active_membership?.branch_ids[0]) return;
    try {
      await client.staffCheckIn(me.active_membership.branch_ids[0], "Faculty mobile check-in");
      setStatusMsg("Shift check-in recorded.");
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Check-in failed.");
    }
  };

  const handleWorkCheckOut = async () => {
    if (!client || !workToday) return;
    try {
      await client.staffCheckOut(workToday.id);
      setStatusMsg("Shift check-out recorded.");
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Check-out failed.");
    }
  };

  const handleSessionAction = async (id: string, action: "start" | "complete") => {
    if (!client) return;
    try {
      if (action === "start") await client.startSession(id);
      else await client.completeSession(id);
      setStatusMsg(`Class ${action === "start" ? "started" : "completed"}.`);
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Action failed.");
    }
  };

  return (
    <MobileScreenShell
      title={me?.user.full_name || "Today"}
      subtitle={me?.active_membership?.institute_name || "Tri - Edu"}
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity onPress={() => router.push("/(teacher)/more")} style={styles.bellBtn}>
          <Ionicons name="notifications" size={18} color={theme.inkSecondary} />
          {(inbox?.unread_count ?? 0) > 0 ? <View style={styles.bellDot} /> : null}
        </TouchableOpacity>
      }
    >
      {statusMsg ? (
        <View style={styles.infoBanner}>
          <Ionicons name="checkmark-circle" size={15} color={theme.primary} />
          <Text style={styles.infoText}>{statusMsg}</Text>
        </View>
      ) : null}

      {/* Compact Shift Attendance Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.iconRow}>
            <Ionicons name="time" size={16} color={theme.primary} />
            <Text style={styles.cardTitle}>Daily Shift Attendance</Text>
          </View>
          <MobileStatusPill
            label={!workToday ? "Not Checked In" : !workToday.check_out_at ? "On Duty" : "Completed"}
            tone={!workToday ? "neutral" : !workToday.check_out_at ? "success" : "primary"}
          />
        </View>
        {!workToday ? (
          <MobileActionButton label="Check In for Today" icon="log-in" compact onPress={handleWorkCheckIn} />
        ) : !workToday.check_out_at ? (
          <MobileActionButton
            label="Check Out Shift"
            variant="secondary"
            icon="log-out"
            compact
            onPress={handleWorkCheckOut}
          />
        ) : (
          <Text style={styles.meta}>Today&apos;s check-in and check-out are recorded.</Text>
        )}
      </View>

      <MobileSectionHeader
        title="Assigned Sessions"
        count={sessions.length}
        actionLabel="Live & Register"
        onAction={() => router.push("/(teacher)/classes")}
      />

      {sessions.length === 0 ? (
        <MobileEmptyCard
          icon="calendar"
          gateLabel="Teacher Schedule"
          heading="No assigned sessions"
          body="Assigned physical, online, and hybrid classes appear here once scheduled."
        />
      ) : (
        <View style={styles.listGroup}>
          {sessions.slice(0, 6).map((s, idx) => (
            <View key={s.id} style={[styles.sessionRow, idx > 0 ? styles.rowDivider : null]}>
              <View style={styles.rowBetween}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {s.subject_name} · {s.batch_name}
                </Text>
                <MobileStatusPill
                  label={s.status}
                  tone={s.status === "STARTED" ? "live" : s.status === "COMPLETED" ? "success" : "neutral"}
                />
              </View>
              <Text style={styles.meta}>
                {new Date(s.scheduled_start_at).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                · {s.classroom_name || s.teaching_mode}
              </Text>
              {s.status === "SCHEDULED" ? (
                <View style={{ alignSelf: "flex-start", marginTop: 4 }}>
                  <MobileActionButton
                    label="Start Class"
                    icon="play"
                    compact
                    onPress={() => handleSessionAction(s.id, "start")}
                  />
                </View>
              ) : s.status === "STARTED" ? (
                <View style={{ alignSelf: "flex-start", marginTop: 4 }}>
                  <MobileActionButton
                    label="Complete Class"
                    variant="secondary"
                    icon="checkmark-done"
                    compact
                    onPress={() => handleSessionAction(s.id, "complete")}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </MobileScreenShell>
  );
}

export function TeacherPlaceholderTab({
  title,
  gateLabel,
  heading,
  body,
}: {
  title: string;
  gateLabel: string;
  heading: string;
  body: string;
}) {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title={title}
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
    >
      <MobileEmptyCard gateLabel={gateLabel} heading={heading} body={body} />
    </MobileScreenShell>
  );
}

export function MobileMorePanel({ roleLabel }: { roleLabel: string }) {
  const router = useRouter();
  const { me, client, signOut } = useMobileAuth();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const data = await client.getInbox().catch(() => null);
      setInbox(data);
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const initials = (me?.user.full_name || roleLabel.slice(0, 2))
    .replace(/^\[DEMO\]\s*/i, "")
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <MobileScreenShell
      title="Profile"
      subtitle="Account & institute notices"
      roleLabel={roleLabel}
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials || "TE"}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {me?.user.full_name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {me?.user.email}
          </Text>
        </View>
        <MobileStatusPill label={me?.active_membership?.role_name || roleLabel} tone="primary" />
      </View>

      <MobileSectionHeader title="Notices" count={inbox?.unread_count ?? 0} />

      <View style={styles.listGroup}>
        {inbox && inbox.notifications.length > 0 ? (
          inbox.notifications.slice(0, 6).map((n, idx) => (
            <View key={n.id} style={[styles.noticeRow, idx > 0 ? styles.rowDivider : null]}>
              <Text style={[styles.rowTitle, !n.is_read ? { fontWeight: "700" } : null]}>{n.title}</Text>
              <Text style={styles.meta}>{n.body}</Text>
            </View>
          ))
        ) : (
          <View style={styles.noticeRow}>
            <Text style={styles.meta}>No recent announcements.</Text>
          </View>
        )}
      </View>

      <MobileSectionHeader title="Account" />
      <View style={styles.listGroup}>
        <TouchableOpacity
          onPress={() => router.push("/(auth)/select-membership")}
          style={styles.settingRow}
        >
          <View style={styles.settingIcon}>
            <Ionicons name="swap-horizontal" size={17} color={theme.primary} />
          </View>
          <Text style={[styles.rowTitle, { flex: 1 }]}>Switch Workspace</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/login");
          }}
          style={[styles.settingRow, styles.rowDivider]}
        >
          <View style={[styles.settingIcon, { backgroundColor: theme.liveSoft }]}>
            <Ionicons name="log-out" size={17} color={theme.live} />
          </View>
          <Text style={[styles.rowTitle, { flex: 1, color: theme.live }]}>Sign Out</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
        </TouchableOpacity>
      </View>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellDot: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.live,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.primarySoft,
    borderWidth: 1,
    borderColor: theme.primaryBorder,
    borderRadius: 10,
    padding: 10,
  },
  infoText: { flex: 1, fontSize: 12.5, color: theme.primary, fontWeight: "500" },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  sessionRow: { padding: 13, gap: 5 },
  rowTitle: { fontSize: 14, fontWeight: "600", color: theme.ink, flex: 1 },
  meta: { fontSize: 12, color: theme.inkSecondary, lineHeight: 17 },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  noticeRow: { padding: 13, gap: 3 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 11,
  },
  settingIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
});
