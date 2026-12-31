import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { MobileInboxPayload } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

type NoticeFilter = "ALL" | "UNREAD" | "ACADEMIC" | "FINANCE";

export default function GuardianNoticesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { setUnreadNoticeCount } = useGuardianWards();
  const [inbox, setInbox] = useState<MobileInboxPayload | null>(null);
  const [filter, setFilter] = useState<NoticeFilter>("ALL");
  const [markingId, setMarkingId] = useState<string | null>(null);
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

  const handleMarkRead = async (notificationId: string) => {
    if (!client || markingId) return;
    setMarkingId(notificationId);
    try {
      await client.markInboxRead(notificationId);
      setInbox((prev) => {
        if (!prev) return prev;
        const nextItems = prev.notifications.map((n) =>
          n.id === notificationId ? { ...n, is_read: true, read_at: new Date().toISOString() } : n,
        );
        const nextUnread = nextItems.filter((n) => !n.is_read).length;
        setUnreadNoticeCount(nextUnread);
        return { unread_count: nextUnread, notifications: nextItems };
      });
    } catch {
      // ignore transient network failure; user can pull to refresh
    } finally {
      setMarkingId(null);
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
      subtitle="Institute announcements, alerts & updates"
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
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
      <View style={styles.summaryBar}>
        <View style={styles.summaryLeft}>
          <Ionicons
            name="notifications"
            size={17}
            color={(inbox?.unread_count ?? 0) > 0 ? theme.primary : theme.inkMuted}
          />
          <Text style={styles.summaryText}>
            {(inbox?.unread_count ?? 0) > 0
              ? `${inbox?.unread_count} unread ${inbox?.unread_count === 1 ? "notice" : "notices"}`
              : "All notices read"}
          </Text>
        </View>
        <Text style={styles.summaryTotal}>{allItems.length} total</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(
          [
            { id: "ALL", label: "All" },
            { id: "UNREAD", label: `Unread (${inbox?.unread_count ?? 0})` },
            { id: "ACADEMIC", label: "Academic" },
            { id: "FINANCE", label: "Finance" },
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

      <MobileSectionHeader title="Announcements & Alerts" count={filtered.length} />

      {filtered.length === 0 ? (
        <MobileEmptyCard
          icon="notifications-off"
          gateLabel="Notice Board"
          heading={filter === "UNREAD" ? "No unread notices" : "No notices found"}
          body="Published institute announcements, absence notifications, exam updates, and fee receipts appear here."
        />
      ) : (
        <View style={styles.listGroup}>
          {filtered.map((n, idx) => (
            <TouchableOpacity
              key={n.id}
              activeOpacity={n.is_read ? 1 : 0.75}
              onPress={() => {
                if (!n.is_read) void handleMarkRead(n.id);
              }}
              style={[
                styles.row,
                idx > 0 ? styles.rowDivider : null,
                !n.is_read ? styles.rowUnread : null,
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={styles.catRow}>
                  {!n.is_read ? <View style={styles.unreadDot} /> : null}
                  <MobileStatusPill
                    label={n.category}
                    tone={
                      n.category.toUpperCase() === "FINANCE"
                        ? "warning"
                        : n.category.toUpperCase() === "ACADEMIC"
                          ? "primary"
                          : "neutral"
                    }
                  />
                </View>
                <Text style={styles.dateText}>
                  {new Date(n.created_at).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              </View>

              <Text style={styles.title}>{n.title}</Text>
              <Text style={styles.body}>{n.body}</Text>

              {!n.is_read ? (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    disabled={markingId === n.id}
                    onPress={() => handleMarkRead(n.id)}
                    style={styles.markBtn}
                  >
                    <Ionicons name="checkmark-done" size={14} color={theme.primary} />
                    <Text style={styles.markBtnText}>
                      {markingId === n.id ? "Marking..." : "Mark as read"}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  profileBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  summaryBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  summaryLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  summaryText: { fontSize: 13, fontWeight: "700", color: theme.ink },
  summaryTotal: { fontSize: 12, color: theme.inkMuted, fontWeight: "600" },
  filterRow: { gap: 7 },
  filterPill: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterPillActive: { backgroundColor: theme.primarySoft, borderColor: theme.primaryBorder },
  filterText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  filterTextActive: { color: theme.primary },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 14, gap: 6 },
  rowUnread: { backgroundColor: "#F8FAFF" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  catRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.primary },
  dateText: { fontSize: 11, color: theme.inkMuted },
  title: { fontSize: 14, fontWeight: "700", color: theme.ink, lineHeight: 19 },
  body: { fontSize: 12.5, color: theme.inkSecondary, lineHeight: 18 },
  actionRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: 2 },
  markBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: theme.primarySoft,
  },
  markBtnText: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
});
