import React, { useState } from "react";
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import { MobileStatusPill, theme } from "../../src/components/RoleScreenScaffold";

export default function MobileSelectMembershipScreen() {
  const router = useRouter();
  const { me, selectMembership, signOut } = useMobileAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const mobileMemberships = (me?.memberships || []).filter(
    (m) => resolveMobileMode(m.role_category) !== null,
  );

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
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.kicker}>TRI - EDU WORKSPACES</Text>
          <Text style={styles.title}>Choose Authorized Role</Text>
          <Text style={styles.sub}>Signed in as {me?.user.email}</Text>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {mobileMemberships.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No Mobile Role Assigned</Text>
            <Text style={styles.sub}>
              This mobile app serves Student, Teacher, and Verified Guardian memberships. Institute administrators
              should sign in via tri-edu.teachermitra.com in the browser.
            </Text>
          </View>
        ) : (
          mobileMemberships.map((m) => {
            const disabled = m.status !== "ACTIVE" || m.institute_status !== "ACTIVE" || busyId === m.id;
            return (
              <TouchableOpacity
                key={m.id}
                activeOpacity={0.82}
                style={[styles.card, disabled ? { opacity: 0.6 } : null]}
                disabled={disabled}
                onPress={() => handleChoose(m.id, m.role_category)}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{m.institute_name}</Text>
                  <MobileStatusPill
                    label={m.status}
                    tone={m.status === "ACTIVE" ? "pine" : "danger"}
                  />
                </View>
                <Text style={styles.sub}>
                  {m.role_name} · {busyId === m.id ? "Opening workspace..." : "Tap to continue →"}
                </Text>
              </TouchableOpacity>
            );
          })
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
  safe: {
    flex: 1,
    backgroundColor: theme.canvas,
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0,
  },
  content: { padding: 20, gap: 14 },
  header: { gap: 4, marginBottom: 4 },
  kicker: { fontSize: 11, fontWeight: "700", color: theme.pine, letterSpacing: 1.3 },
  title: { fontSize: 22, fontWeight: "700", color: theme.ink },
  sub: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 19 },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    padding: 16,
    gap: 6,
    elevation: 1,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink, flex: 1 },
  errorBox: {
    backgroundColor: theme.dangerSoft,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    borderRadius: 10,
    padding: 12,
  },
  errorText: { color: theme.danger, fontSize: 13 },
  logoutBtn: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    backgroundColor: theme.dangerSoft,
    marginTop: 10,
  },
  logoutText: { color: theme.danger, fontWeight: "700", fontSize: 14 },
});
