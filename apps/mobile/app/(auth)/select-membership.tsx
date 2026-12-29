import React, { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, radii, spacing } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";

export default function MobileSelectMembershipScreen() {
  const router = useRouter();
  const { me, selectMembership, signOut } = useMobileAuth();
  const [error, setError] = useState("");

  const mobileMemberships = (me?.memberships || []).filter(
    (m) => resolveMobileMode(m.role_category) !== null,
  );

  const handleChoose = async (id: string, roleCategory: string) => {
    setError("");
    try {
      await selectMembership(id);
      const mode = resolveMobileMode(roleCategory);
      if (mode === "TEACHER") router.replace("/(teacher)/today");
      else if (mode === "STUDENT") router.replace("/(student)/today");
      else if (mode === "GUARDIAN") router.replace("/(guardian)/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to switch workspace.");
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Choose Authorized Role</Text>
        <Text style={styles.sub}>Signed in as {me?.user.email}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {mobileMemberships.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No Mobile Role Assigned</Text>
            <Text style={styles.sub}>
              This mobile app serves Teacher, Student, and Verified Guardian memberships. Administrative roles use the
              browser workspace.
            </Text>
          </View>
        ) : (
          mobileMemberships.map((m) => (
            <TouchableOpacity
              key={m.id}
              style={styles.card}
              disabled={m.status !== "ACTIVE" || m.institute_status !== "ACTIVE"}
              onPress={() => handleChoose(m.id, m.role_category)}
            >
              <Text style={styles.cardTitle}>{m.institute_name}</Text>
              <Text style={styles.sub}>
                {m.role_name} · {m.status}
              </Text>
            </TouchableOpacity>
          ))
        )}

        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/login");
          }}
        >
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing[4], gap: spacing[3] },
  title: { fontSize: 20, fontWeight: "600", color: colors.textPrimary },
  sub: { fontSize: 14, color: colors.textSecondary },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    gap: 4,
  },
  cardTitle: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  error: { color: colors.status.dangerText, fontSize: 13 },
  logoutBtn: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.status.dangerBorder,
    backgroundColor: colors.status.dangerBg,
    marginTop: spacing[3],
  },
  logoutText: { color: colors.status.dangerText, fontWeight: "600" },
});
