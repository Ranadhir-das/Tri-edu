import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { MobileInboxPayload } from "../../src/api/client";
import {
  MobileDetailSheet,
  MobileEmptyCard,
  MobileScreenShell,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import {
  formatFriendlyStatus,
  formatFullDate,
  formatShortDate,
  getInitials,
} from "../../src/utils/formatters";

type NoticeFilter = "ALL" | "UNREAD" | "ACADEMIC" | "FINANCE";
type NoticeItem = MobileInboxPayload["notifications"][number];

export default function GuardianNoticesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { setUnreadNoticeCount } = useGuardianWards();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [filter, setFilter] = useState<NoticeFilter>("ALL");
  const [activeNotice, setActiveNotice] = useState<NoticeItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const data = await client.getInbox().catch(() => ({ unread_count: 0, notifications: [] }));
      setInbox(data);
      setUnreadNoticeCount(data.unread_count ?? 0);
    } finally {
      setRefreshing(false);
    }
  }, [client, setUnreadNoticeCount]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenNotice = async (item: NoticeItem) => {
    setActiveNotice(item);
    if (!item.is_read && client) {
      await client.markInboxRead(item.id).catch(() => undefined);
      setInbox((prev) => {
        if (!prev) return prev;
        const nextItems = prev.notifications.map((n) =>
          n.id === item.id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n,
        );
        const nextUnread = nextItems.filter((n) => !n.is_read).length;
        setUnreadNoticeCount(nextUnread);
        return { unread_count: nextUnread, notifications: nextItems };
      });
    }
  };

  const allItems = inbox?.notifications || [];
  const filtered = allItems.filter((n) => {
    if (filter === "ALL") return true;
    if (filter === "UNREAD") return !n.is_read;
    if (filter === "ACADEMIC") return n.category.toUpperCase() === "ACADEMIC";
    if (filter === "FINANCE") return n.category.toUpperCase() === "FINANCE";
    return true;
  });

  return (
    <MobileScreenShell
      title="Notices"
      subtitle={
        (inbox?.unread_count ?? 0) > 0
          ? `${inbox?.unread_count} unread announcements`
          : "All caught up"
      }
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(
          [
            { id: "ALL", label: "All" },
            { id: "UNREAD", label: `Unread (${inbox?.unread_count ?? 0})` },
            { id: "ACADEMIC", label: "Academic" },
            { id: "FINANCE", label: "Fees" },
          ] as const
        ).map((f) => {
          const active = filter === f.id;
          return (
            <TouchableOpacity
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[styles.filterPill, active ? styles.filterPillActive : null]}
            >
              <Text style={[styles.filterText, active ? styles.filterTextActive : null]}>{f.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filtered.length === 0 ? (
        <MobileEmptyCard
          icon="notifications-off-outline"
          heading={filter === "UNREAD" ? "No unread notices" : "No notices yet"}
          body="Announcements, exam alerts, absence updates, and fee notices appear here."
        />
      ) : (
        <View style={styles.cardList}>
          {filtered.map((n, idx) => (
            <TouchableOpacity
              key={n.id}
              activeOpacity={0.72}
              onPress={() => handleOpenNotice(n)}
              style={[styles.row, idx > 0 ? styles.rowDivider : null]}
            >
              <View style={styles.rowTop}>
                <View style={styles.catRow}>
                  {!n.is_read ? <View style={styles.unreadDot} /> : null}
                  <MobileStatusPill
                    label={formatFriendlyStatus(n.category)}
                    tone={
                      n.category.toUpperCase() === "FINANCE"
                        ? "warning"
                        : n.category.toUpperCase() === "ACADEMIC"
                          ? "primary"
                          : "neutral"
                    }
                  />
                </View>
                <Text style={styles.dateText}>{formatShortDate(n.created_at)}</Text>
              </View>
              <Text style={styles.title}>{n.title}</Text>
              <Text style={styles.body} numberOfLines={2}>
                {n.body}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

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
  filterRow: { gap: 8 },
  filterPill: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterPillActive: { backgroundColor: theme.primarySoft, borderColor: theme.primaryBorder },
  filterText: { fontSize: 13, fontWeight: "600", color: theme.inkSecondary },
  filterTextActive: { color: theme.primary },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 16, gap: 6 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  catRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary },
  dateText: { fontSize: 12, color: theme.inkMuted },
  title: { fontSize: 15.5, fontWeight: "700", color: theme.ink, lineHeight: 21 },
  body: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 19 },
  sheetBody: { fontSize: 15, color: theme.inkSecondary, lineHeight: 23 },
});
