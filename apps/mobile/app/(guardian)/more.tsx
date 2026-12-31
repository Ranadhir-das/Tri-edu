import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { useAppUpdate } from "../../src/updates/AppUpdateContext";
import { APP_DISPLAY_NAME } from "../../src/config/appVariant";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import {
  MobileActionButton,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import { cleanDisplayName, formatFriendlyStatus, getInitials } from "../../src/utils/formatters";

export default function GuardianMoreScreen() {
  const router = useRouter();
  const { me, signOut } = useMobileAuth();
  const { wards } = useGuardianWards();
  const {
    installedVersion,
    updateAvailable,
    checking,
    lastCheckMessage,
    checkForUpdate,
    openUpdateModal,
  } = useAppUpdate();

  const mobileRoles = (me?.memberships || []).filter(
    (m) => resolveMobileMode(m.role_category) !== null,
  );

  return (
    <MobileScreenShell
      title="Profile"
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
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(me?.user.full_name, "P")}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>{cleanDisplayName(me?.user.full_name, "Parent")}</Text>
          <Text style={styles.meta}>{me?.user.email}</Text>
        </View>
      </View>

      <MobileSectionHeader title="Linked students" count={wards.length} />
      <View style={styles.cardList}>
        {wards.length === 0 ? (
          <View style={styles.row}>
            <Text style={styles.meta}>No verified student links yet.</Text>
          </View>
        ) : (
          wards.map((w, idx) => (
            <View key={w.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{cleanDisplayName(w.student_name)}</Text>
                <Text style={styles.meta}>{formatFriendlyStatus(w.relationship_type)}</Text>
              </View>
              <MobileStatusPill label="Verified" tone="success" />
            </View>
          ))
        )}
      </View>

      <MobileSectionHeader title="App & Account" />
      <View style={styles.cardList}>
        <TouchableOpacity
          activeOpacity={0.72}
          disabled={checking}
          onPress={() => {
            if (updateAvailable) openUpdateModal();
            else void checkForUpdate(true);
          }}
          style={styles.row}
        >
          <View style={[styles.rowIcon, { backgroundColor: theme.primarySoft }]}>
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

        {mobileRoles.length > 1 ? (
          <TouchableOpacity
            activeOpacity={0.72}
            onPress={() => router.replace("/(auth)/select-membership")}
            style={[styles.row, styles.rowDivider]}
          >
            <View style={[styles.rowIcon, { backgroundColor: theme.surfaceMuted }]}>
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

      <Text style={styles.versionText}>
        {APP_DISPLAY_NAME} · v{installedVersion}
      </Text>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  backText: { fontSize: 13, fontWeight: "700", color: theme.ink },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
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
  name: { fontSize: 17, fontWeight: "700", color: theme.ink },
  meta: { fontSize: 13, color: theme.inkSecondary },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 15, gap: 12 },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  versionText: { textAlign: "center", fontSize: 12, color: theme.inkMuted, marginTop: 4 },
});
