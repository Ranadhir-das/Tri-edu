import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { APP_DISPLAY_NAME, APP_VERSION } from "../../src/config/appVariant";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import {
  MobileActionButton,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianMoreScreen() {
  const router = useRouter();
  const { me, signOut } = useMobileAuth();
  const { wards } = useGuardianWards();

  const mobileRoles = (me?.memberships || []).filter(
    (m) => resolveMobileMode(m.role_category) !== null,
  );

  return (
    <MobileScreenShell
      title="Parent Profile"
      subtitle={me?.active_membership?.institute_name || APP_DISPLAY_NAME}
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || APP_DISPLAY_NAME}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Back to home"
          onPress={() => router.replace("/(guardian)/home")}
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={18} color={theme.ink} />
          <Text style={styles.backText}>Home</Text>
        </TouchableOpacity>
      }
    >
      <View style={styles.card}>
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={20} color={theme.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{me?.user.full_name}</Text>
            <Text style={styles.meta}>{me?.user.email}</Text>
          </View>
          <MobileStatusPill label="Guardian" tone="primary" />
        </View>
        <View style={styles.divider} />
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Institute</Text>
          <Text style={styles.infoVal}>{me?.active_membership?.institute_name || "—"}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Access Level</Text>
          <Text style={styles.infoVal}>{me?.active_membership?.role_name || "Parent / Guardian"}</Text>
        </View>
      </View>

      <MobileSectionHeader title="Verified Linked Students" count={wards.length} />
      <View style={styles.listGroup}>
        {wards.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.meta}>No verified student links on this account yet.</Text>
          </View>
        ) : (
          wards.map((w, idx) => (
            <View key={w.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.wardName}>{w.student_name}</Text>
                <Text style={styles.meta}>
                  Relationship: {w.relationship_type}
                  {w.student_email ? ` · ${w.student_email}` : ""}
                </Text>
              </View>
              <MobileStatusPill label={w.status || "VERIFIED"} tone="success" />
            </View>
          ))
        )}
      </View>

      {mobileRoles.length > 1 ? (
        <MobileActionButton
          label="Switch Authorized Workspace"
          variant="secondary"
          icon="swap-horizontal"
          onPress={() => router.replace("/(auth)/select-membership")}
        />
      ) : null}

      <MobileActionButton
        label="Sign Out"
        danger
        icon="log-out"
        onPress={async () => {
          await signOut();
          router.replace("/(auth)/login");
        }}
      />

      <Text style={styles.versionText}>
        {APP_DISPLAY_NAME} · v{APP_VERSION} · Secure Guardian Session
      </Text>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: theme.surfaceMuted,
  },
  backText: { fontSize: 12, fontWeight: "700", color: theme.ink },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 15, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 12, color: theme.inkSecondary },
  divider: { height: 1, backgroundColor: theme.borderLight },
  infoRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  infoLabel: { fontSize: 12, color: theme.inkMuted },
  infoVal: { fontSize: 12.5, fontWeight: "600", color: theme.ink },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 13, gap: 8 },
  wardName: { fontSize: 13.5, fontWeight: "700", color: theme.ink },
  versionText: {
    textAlign: "center",
    fontSize: 11,
    color: theme.inkMuted,
    marginTop: 4,
  },
});
