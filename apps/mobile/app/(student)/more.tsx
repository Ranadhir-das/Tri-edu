import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileInboxPayload } from "../../src/api/client";
import {
  MobileActionButton,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { OfflineStorageSummary, sharedResourceOfflineStore } from "../../src/offline/resourceOfflineStore";

export default function StudentMoreScreen() {
  const router = useRouter();
  const { me, client, signOut } = useMobileAuth();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [storage, setStorage] = useState<OfflineStorageSummary>({ fileCount: 0, totalBytes: 0, expiredCount: 0 });
  const [noticeMsg, setNoticeMsg] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const accountId = me?.user.id ?? "";
  const instituteId = me?.active_membership?.institute_id ?? "";
  const membershipId = me?.active_membership?.id ?? "";

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const [inb, sum] = await Promise.all([
        client.getInbox().catch(() => null),
        accountId && instituteId && membershipId
          ? sharedResourceOfflineStore.getStorageSummary(accountId, instituteId, membershipId)
          : Promise.resolve({ fileCount: 0, totalBytes: 0, expiredCount: 0 }),
      ]);
      setInbox(inb);
      setStorage(sum);
    } finally {
      setRefreshing(false);
    }
  }, [client, accountId, instituteId, membershipId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    if (!client) return;
    await client.markInboxRead(id).catch(() => undefined);
    await load();
  };

  const handleClearOffline = async () => {
    if (!accountId) return;
    await sharedResourceOfflineStore.wipeAllForAccount(accountId);
    setNoticeMsg("Cleared all offline study downloads from this device.");
    await load();
  };

  const initials = (me?.user.full_name || "ST")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <MobileScreenShell
      title="Profile & Notices"
      subtitle="Account details, institute notices, and device storage."
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {/* Identity Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.profileName}>{me?.user.full_name || "Student"}</Text>
          <Text style={styles.profileEmail}>{me?.user.email}</Text>
          <View style={{ marginTop: 4 }}>
            <MobileStatusPill label={me?.active_membership?.role_name || "Student"} tone="pine" />
          </View>
        </View>
      </View>

      {noticeMsg ? (
        <View style={styles.okBox}>
          <Text style={styles.okText}>{noticeMsg}</Text>
        </View>
      ) : null}

      {/* Offline Storage Card */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Offline Study Storage</Text>
          <Text style={styles.storageStat}>
            {storage.fileCount} file(s) · {(storage.totalBytes / 1024).toFixed(1)} KB
          </Text>
        </View>
        <Text style={styles.meta}>
          Offline materials are strictly scoped to your account and wiped automatically on logout.
        </Text>
        {storage.fileCount > 0 ? (
          <MobileActionButton
            label="Clear Offline Downloads"
            variant="secondary"
            compact
            onPress={handleClearOffline}
          />
        ) : null}
      </View>

      {/* Notices Inbox */}
      <MobileSectionHeader title="Institute Notices" count={inbox?.unread_count ?? 0} />

      {inbox && inbox.notifications.length > 0 ? (
        <View style={styles.card}>
          {inbox.notifications.slice(0, 8).map((n) => (
            <TouchableOpacity
              key={n.id}
              activeOpacity={0.75}
              onPress={() => {
                if (!n.is_read) void handleMarkRead(n.id);
              }}
              style={styles.noticeRow}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.noticeTitle, !n.is_read ? { fontWeight: "800" } : null]}>
                  {n.title}
                </Text>
                {!n.is_read ? <MobileStatusPill label="NEW" tone="terracotta" /> : null}
              </View>
              <Text style={styles.meta}>{n.body}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.meta}>No institute announcements in your inbox yet.</Text>
        </View>
      )}

      {/* Workspace & Session Controls */}
      <View style={{ gap: 10, marginTop: 4 }}>
        <MobileActionButton
          label="Switch Institute / Role"
          variant="secondary"
          onPress={() => router.push("/(auth)/select-membership")}
        />
        <MobileActionButton
          label="Sign Out Safely"
          variant="danger"
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/login");
          }}
        />
      </View>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    padding: 16,
    elevation: 1,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: theme.pine,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  profileName: { fontSize: 17, fontWeight: "800", color: theme.ink },
  profileEmail: { fontSize: 13, color: theme.inkSecondary },

  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 15,
    padding: 16,
    gap: 9,
    elevation: 1,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  storageStat: { fontSize: 12.5, fontWeight: "700", color: theme.pine },
  meta: { fontSize: 12.5, color: theme.inkSecondary, lineHeight: 18 },
  noticeRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: theme.linen,
    gap: 4,
  },
  noticeTitle: { fontSize: 14, fontWeight: "600", color: theme.ink, flex: 1 },
  okBox: {
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 11,
  },
  okText: { color: theme.success, fontSize: 12.5, fontWeight: "600" },
});
