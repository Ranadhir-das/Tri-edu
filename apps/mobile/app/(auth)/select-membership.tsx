import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { IS_PARENT_APP } from "../../src/config/appVariant";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import { MobileStatusPill, theme } from "../../src/components/RoleScreenScaffold";

export default function MobileSelectMembershipScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me, selectMembership, signOut } = useMobileAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const mobileMemberships = (me?.memberships || []).filter((m) => {
    const resolved = resolveMobileMode(m.role_category);
    return IS_PARENT_APP ? resolved === "GUARDIAN" : resolved !== null;
  });

  const handleChoose = async (id: string, roleCategory: string) => {
    setError("");
    setBusyId(id);
    try {
      await selectMembership(id);
      const mode = resolveMobileMode(roleCategory);
      if (mode === "TEACHER") router.replace("/(teacher)/today");
      else if (mode === "STUDENT") router.replace("/(student)/today");
      else if (mode === "GUARDIAN") router.replace("/(guardian)/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to switch workspace.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Select Workspace</Text>
          <Text style={styles.sub}>{me?.user.email}</Text>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="close-circle" size={16} color={theme.live} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {mobileMemberships.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="business" size={22} color={theme.inkMuted} />
            <Text style={styles.cardTitle}>No Mobile Role Assigned</Text>
            <Text style={styles.sub}>
              This app supports Student, Teacher, and Guardian accounts. Administrators sign in via the web dashboard.
            </Text>
          </View>
        ) : (
          <View style={styles.listGroup}>
            {mobileMemberships.map((m, idx) => {
              const disabled = m.status !== "ACTIVE" || m.institute_status !== "ACTIVE" || busyId === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  activeOpacity={0.75}
                  style={[
                    styles.row,
                    idx > 0 ? styles.rowDivider : null,
                    disabled ? { opacity: 0.55 } : null,
                  ]}
                  disabled={disabled}
                  onPress={() => handleChoose(m.id, m.role_category)}
                >
                  <View style={styles.rowIcon}>
                    <Ionicons name="school" size={18} color={theme.primary} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {m.institute_name}
                    </Text>
                    <Text style={styles.rowSub}>
                      {busyId === m.id ? "Opening..." : m.role_name}
                    </Text>
                  </View>
                  <MobileStatusPill
                    label={m.status}
                    tone={m.status === "ACTIVE" ? "success" : "live"}
                  />
                  <Ionicons name="chevron-forward" size={16} color={theme.inkMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/login");
          }}
        >
          <Ionicons name="log-out" size={16} color={theme.live} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 20, gap: 16 },
  header: { gap: 3, marginTop: 8 },
  title: { fontSize: 22, fontWeight: "800", color: theme.ink, letterSpacing: -0.3 },
  sub: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 19 },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 11,
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBody: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  rowSub: { fontSize: 12.5, color: theme.inkSecondary },
  emptyCard: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 20,
    gap: 8,
    alignItems: "flex-start",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.liveSoft,
    borderWidth: 1,
    borderColor: theme.liveBorder,
    borderRadius: 10,
    padding: 11,
  },
  errorText: { flex: 1, color: theme.live, fontSize: 12.5 },
  logoutBtn: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.surface,
    marginTop: 6,
  },
  logoutText: { color: theme.live, fontWeight: "600", fontSize: 13.5 },
});
