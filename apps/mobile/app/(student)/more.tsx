import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileInboxPayload } from "../../src/api/client";
import {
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
    setNoticeMsg("Cleared offline downloads.");
    await load();
  };

  const initials = (me?.user.full_name || "ST")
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
      subtitle="Account, notices & settings"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {/* Compact Account Identity Row */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials || "ST"}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.profileName} numberOfLines={1}>
            {me?.user.full_name || "Student"}
          </Text>
          <Text style={styles.profileEmail} numberOfLines={1}>
            {me?.user.email}
          </Text>
        </View>
        <MobileStatusPill label={me?.active_membership?.role_name || "Student"} tone="primary" />
      </View>

      {noticeMsg ? (
        <View style={styles.okBanner}>
          <Ionicons name="checkmark-circle" size={15} color={theme.success} />
          <Text style={styles.okText}>{noticeMsg}</Text>
        </View>
      ) : null}

      {/* Notices */}
      <MobileSectionHeader title="Notices" count={inbox?.unread_count ?? 0} />

      <View style={styles.listGroup}>
        {inbox && inbox.notifications.length > 0 ? (
          inbox.notifications.slice(0, 8).map((n, idx) => (
            <TouchableOpacity
              key={n.id}
              activeOpacity={0.7}
              onPress={() => {
                if (!n.is_read) void handleMarkRead(n.id);
              }}
              style={[styles.noticeRow, idx > 0 ? styles.rowDivider : null]}
            >
              <View style={[styles.unreadDot, { opacity: n.is_read ? 0 : 1 }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.noticeTitle, !n.is_read ? { fontWeight: "700" } : null]}>
                  {n.title}
                </Text>
                <Text style={styles.meta}>{n.body}</Text>
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.emptyNotice}>
            <Text style={styles.meta}>No announcements yet.</Text>
          </View>
        )}
      </View>

      {/* Settings & Account Actions (Native Grouped Rows) */}
      <MobileSectionHeader title="Account & Storage" />

      <View style={styles.listGroup}>
        <View style={styles.settingRow}>
          <View style={styles.settingIcon}>
            <Ionicons name="cloud-done" size={17} color={theme.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.settingTitle}>Offline Downloads</Text>
            <Text style={styles.meta}>
              {storage.fileCount} file(s) · {(storage.totalBytes / 1024).toFixed(1)} KB
            </Text>
          </View>
          {storage.fileCount > 0 ? (
            <TouchableOpacity onPress={handleClearOffline} hitSlop={8}>
              <Text style={styles.clearLink}>Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push("/(auth)/select-membership")}
          style={[styles.settingRow, styles.rowDivider]}
        >
          <View style={styles.settingIcon}>
            <Ionicons name="swap-horizontal" size={17} color={theme.primary} />
          </View>
          <Text style={[styles.settingTitle, { flex: 1 }]}>Switch Workspace</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/login");
          }}
          style={[styles.settingRow, styles.rowDivider]}
        >
          <View style={[styles.settingIcon, { backgroundColor: theme.liveSoft }]}>
            <Ionicons name="log-out" size={17} color={theme.live} />
          </View>
          <Text style={[styles.settingTitle, { flex: 1, color: theme.live }]}>Sign Out</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
        </TouchableOpacity>
      </View>

      <Text style={{ textAlign: "center", fontSize: 11, color: theme.inkMuted, marginTop: 4 }}>
        Tri - Edu Student App · v1.0.4
      </Text>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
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
  profileName: { fontSize: 15, fontWeight: "700", color: theme.ink },
  profileEmail: { fontSize: 12, color: theme.inkSecondary },

  okBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 10,
  },
  okText: { flex: 1, color: theme.success, fontSize: 12, fontWeight: "500" },

  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  noticeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 13,
    gap: 10,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.primary,
    marginTop: 5,
  },
  noticeTitle: { fontSize: 13.5, fontWeight: "500", color: theme.ink },
  emptyNotice: { padding: 14 },
  meta: { fontSize: 12, color: theme.inkSecondary, lineHeight: 17 },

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
  settingTitle: { fontSize: 14, fontWeight: "600", color: theme.ink },
  clearLink: { fontSize: 12.5, fontWeight: "600", color: theme.live },
});
