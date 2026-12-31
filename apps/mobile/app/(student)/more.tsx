import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useAppUpdate } from "../../src/updates/AppUpdateContext";
import { MobileInboxPayload } from "../../src/api/client";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import {
  MobileActionButton,
  MobileDetailSheet,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { OfflineStorageSummary, sharedResourceOfflineStore } from "../../src/offline/resourceOfflineStore";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatFullDate,
  formatShortDate,
  getInitials,
} from "../../src/utils/formatters";

type NoticeItem = MobileInboxPayload["notifications"][number];

export default function StudentMoreScreen() {
  const router = useRouter();
  const { me, client, signOut } = useMobileAuth();
  const {
    installedVersion,
    updateAvailable,
    checking,
    lastCheckMessage,
    checkForUpdate,
    openUpdateModal,
  } = useAppUpdate();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [activeNotice, setActiveNotice] = useState<NoticeItem | null>(null);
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

  const handleOpenNotice = async (item: NoticeItem) => {
    setActiveNotice(item);
    if (!item.is_read && client) {
      await client.markInboxRead(item.id).catch(() => undefined);
      setInbox((prev) => {
        if (!prev) return prev;
        const next = prev.notifications.map((n) => (n.id === item.id ? { ...n, is_read: true } : n));
        return { unread_count: next.filter((n) => !n.is_read).length, notifications: next };
      });
    }
  };

  const handleClearOffline = async () => {
    if (!accountId) return;
    await sharedResourceOfflineStore.wipeAllForAccount(accountId);
    setNoticeMsg("Cleared offline downloads.");
    await load();
  };

  const mobileRoles = (me?.memberships || []).filter(
    (m) => resolveMobileMode(m.role_category) !== null,
  );

  return (
    <MobileScreenShell
      title="Profile"
      subtitle={me?.active_membership?.institute_name || "Tri - Edu"}
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(me?.user.full_name, "S")}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.profileName} numberOfLines={1}>
            {cleanDisplayName(me?.user.full_name, "Student")}
          </Text>
          <Text style={styles.profileEmail} numberOfLines={1}>
            {me?.user.email}
          </Text>
        </View>
      </View>

      {noticeMsg ? (
        <View style={styles.okBanner}>
          <Ionicons name="checkmark-circle" size={16} color={theme.success} />
          <Text style={styles.okText}>{noticeMsg}</Text>
        </View>
      ) : null}

      <MobileSectionHeader title="Notices" count={inbox?.unread_count ?? 0} />
      <View style={styles.cardList}>
        {inbox && inbox.notifications.length > 0 ? (
          inbox.notifications.slice(0, 6).map((n, idx) => (
            <TouchableOpacity
              key={n.id}
              activeOpacity={0.72}
              onPress={() => handleOpenNotice(n)}
              style={[styles.noticeRow, idx > 0 ? styles.rowDivider : null]}
            >
              <View style={styles.noticeTop}>
                <View style={styles.titleRow}>
                  {!n.is_read ? <View style={styles.unreadDot} /> : null}
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {n.title}
                  </Text>
                </View>
                <Text style={styles.dateText}>{formatShortDate(n.created_at)}</Text>
              </View>
              <Text style={styles.meta} numberOfLines={2}>
                {n.body}
              </Text>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.emptyNotice}>
            <Text style={styles.meta}>No announcements yet.</Text>
          </View>
        )}
      </View>

      <MobileSectionHeader title="App & Storage" />
      <View style={styles.cardList}>
        <TouchableOpacity
          activeOpacity={0.72}
          disabled={checking}
          onPress={() => {
            if (updateAvailable) openUpdateModal();
            else void checkForUpdate(true);
          }}
          style={styles.settingRow}
        >
          <View style={[styles.settingIcon, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="cloud-download-outline" size={18} color={theme.primary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.rowTitle}>
              {updateAvailable ? "Install App Update" : "Check for Updates"}
            </Text>
            <Text style={styles.meta}>
              {checking
                ? "Checking for newer version..."
                : lastCheckMessage || `Installed version v${installedVersion}`}
            </Text>
          </View>
          {updateAvailable ? (
            <MobileStatusPill label="Update" tone="primary" />
          ) : (
            <Ionicons name="chevron-forward" size={17} color={theme.inkMuted} />
          )}
        </TouchableOpacity>

        <View style={[styles.settingRow, styles.rowDivider]}>
          <View style={[styles.settingIcon, { backgroundColor: theme.surfaceMuted }]}>
            <Ionicons name="folder-outline" size={18} color={theme.inkSecondary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.rowTitle}>Offline notes</Text>
            <Text style={styles.meta}>
              {storage.fileCount} saved · {(storage.totalBytes / 1024).toFixed(1)} KB
            </Text>
          </View>
          {storage.fileCount > 0 ? (
            <TouchableOpacity onPress={handleClearOffline} hitSlop={10}>
              <Text style={styles.clearLink}>Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {mobileRoles.length > 1 ? (
          <TouchableOpacity
            activeOpacity={0.72}
            onPress={() => router.push("/(auth)/select-membership")}
            style={[styles.settingRow, styles.rowDivider]}
          >
            <View style={[styles.settingIcon, { backgroundColor: theme.surfaceMuted }]}>
              <Ionicons name="swap-horizontal" size={18} color={theme.inkSecondary} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.rowTitle}>Switch workspace</Text>
              <Text style={styles.meta}>Change institute or role</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={theme.inkMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <MobileActionButton
        label="Sign Out"
        danger
        icon="log-out-outline"
        onPress={async () => {
          await signOut();
          router.replace("/(auth)/login");
        }}
      />

      <Text style={styles.versionText}>Tri - Edu · v{installedVersion}</Text>

      <MobileDetailSheet
        visible={Boolean(activeNotice)}
        title={activeNotice?.title || "Notice"}
        subtitle={
          activeNotice
            ? `${formatFriendlyStatus(activeNotice.category)} · ${formatFullDate(activeNotice.created_at)}`
            : undefined
        }
        onClose={() => setActiveNotice(null)}
      >
        <Text style={styles.sheetBody}>{activeNotice?.body}</Text>
      </MobileDetailSheet>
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
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 17, fontWeight: "800", color: theme.primary },
  profileName: { fontSize: 17, fontWeight: "700", color: theme.ink },
  profileEmail: { fontSize: 13, color: theme.inkSecondary },
  okBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.successSoft,
    borderRadius: 12,
    padding: 12,
  },
  okText: { fontSize: 13, color: theme.success, fontWeight: "600" },
  cardList: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 16,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  noticeRow: { padding: 15, gap: 5 },
  noticeTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 7, flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary },
  dateText: { fontSize: 12, color: theme.inkMuted },
  emptyNotice: { padding: 16 },
  settingRow: { flexDirection: "row", alignItems: "center", padding: 15, gap: 12 },
  settingIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 15, fontWeight: "700", color: theme.ink, flexShrink: 1 },
  meta: { fontSize: 13, color: theme.inkSecondary, lineHeight: 18 },
  clearLink: { fontSize: 13.5, fontWeight: "700", color: theme.live },
  versionText: { textAlign: "center", fontSize: 12, color: theme.inkMuted, marginTop: 4 },
  sheetBody: { fontSize: 15, color: theme.inkSecondary, lineHeight: 23 },
});
