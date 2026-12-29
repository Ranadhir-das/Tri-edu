import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileInboxPayload, MobileSessionRow } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherTodayScreen() {
  const { me, client } = useMobileAuth();
  const [sessions, setSessions] = useState<MobileSessionRow[]>([]);
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [workToday, setWorkToday] = useState<{ id: string; check_out_at: string | null } | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const load = useCallback(async () => {
    if (!client) return;
    try {
      const [se, inb, wk] = await Promise.all([
        client.getSessions(),
        client.getInbox().catch(() => ({ unread_count: 0, notifications: [] })),
        client.getStaffAttendance().catch(() => []),
      ]);
      setSessions(se);
      setInbox(inb);
      const todayIso = new Date().toISOString().slice(0, 10);
      const match = wk.find((r) => r.work_date === todayIso);
      setWorkToday(match ? { id: match.id, check_out_at: match.check_out_at } : null);
    } catch {
      setStatusMsg("Unable to sync schedule right now.");
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleWorkCheckIn = async () => {
    if (!client || !me?.active_membership?.branch_ids[0]) return;
    try {
      await client.staffCheckIn(me.active_membership.branch_ids[0], "Mobile faculty check-in");
      setStatusMsg("Work check-in recorded.");
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Check-in failed.");
    }
  };

  const handleWorkCheckOut = async () => {
    if (!client || !workToday) return;
    try {
      await client.staffCheckOut(workToday.id);
      setStatusMsg("Work check-out recorded.");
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
      title="Today"
      subtitle={`Signed in as ${me?.user.full_name || "Teacher"}`}
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {statusMsg ? (
        <Text style={{ fontSize: 13, color: colors.teal700, fontWeight: "500" }}>{statusMsg}</Text>
      ) : null}

      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.borderDefault,
          borderRadius: 8,
          padding: 14,
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
          Work Shift Attendance
        </Text>
        {!workToday ? (
          <MobileActionButton label="Check In for Today" onPress={handleWorkCheckIn} />
        ) : !workToday.check_out_at ? (
          <MobileActionButton label="Check Out Shift" onPress={handleWorkCheckOut} />
        ) : (
          <Text style={{ fontSize: 13, color: colors.textPrimary }}>Today&apos;s shift check-in &amp; check-out recorded.</Text>
        )}
      </View>

      {sessions.length === 0 ? (
        <MobileEmptyCard
          gateLabel="Teacher Schedule"
          heading="No assigned sessions scheduled"
          body="Assigned physical, online, and hybrid classes appear here once configured in the institute timetable."
        />
      ) : (
        sessions.slice(0, 6).map((s) => (
          <View
            key={s.id}
            style={{
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.borderDefault,
              borderRadius: 8,
              padding: 14,
              gap: 6,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "600", color: colors.textPrimary }}>
              {s.subject_name} · {s.batch_name}
            </Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary }}>
              {new Date(s.scheduled_start_at).toLocaleString()} · {s.classroom_name || s.teaching_mode} · {s.status}
            </Text>
            {s.status === "SCHEDULED" ? (
              <MobileActionButton label="Start Class" onPress={() => handleSessionAction(s.id, "start")} />
            ) : null}
            {s.status === "STARTED" ? (
              <MobileActionButton label="Complete Class" onPress={() => handleSessionAction(s.id, "complete")} />
            ) : null}
          </View>
        ))
      )}

      {inbox && inbox.notifications.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            Recent Notices ({inbox.unread_count} unread)
          </Text>
          {inbox.notifications.slice(0, 3).map((n) => (
            <Text key={n.id} style={{ fontSize: 13, color: colors.textPrimary }}>
              • {n.title}
            </Text>
          ))}
        </View>
      ) : null}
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
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard gateLabel={gateLabel} heading={heading} body={body} />
    </MobileScreenShell>
  );
}

export function MobileMorePanel({ roleLabel }: { roleLabel: string }) {
  const router = useRouter();
  const { me, client, signOut } = useMobileAuth();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);

  useEffect(() => {
    if (!client) return;
    void client
      .getInbox()
      .then(setInbox)
      .catch(() => setInbox(null));
  }, [client]);

  return (
    <MobileScreenShell
      title="Profile & Notices"
      roleLabel={roleLabel}
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.borderDefault,
          borderRadius: 8,
          padding: 16,
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "600", color: colors.textPrimary }}>
          {me?.user.full_name}
        </Text>
        <Text style={{ fontSize: 13, color: colors.textSecondary }}>{me?.user.email}</Text>
        <Text style={{ fontSize: 13, color: colors.textSecondary }}>
          Active Role: {me?.active_membership?.role_name}
        </Text>
      </View>

      {inbox && inbox.notifications.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            Notices Inbox ({inbox.unread_count} unread)
          </Text>
          {inbox.notifications.slice(0, 5).map((n) => (
            <View key={n.id} style={{ gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: n.is_read ? "400" : "600", color: colors.textPrimary }}>
                {n.title}
              </Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary }}>{n.body}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <MobileActionButton
        label="Switch Institute / Role"
        onPress={() => router.push("/(auth)/select-membership")}
      />
      <MobileActionButton
        label="Sign Out"
        danger
        onPress={async () => {
          await signOut();
          router.replace("/(auth)/login");
        }}
      />
    </MobileScreenShell>
  );
}
