import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE, useMobileAuth } from "../../src/auth/AuthContext";
import { MobileApiError } from "../../src/api/client";
import {
  APP_DISPLAY_NAME,
  APP_EMAIL_PLACEHOLDER,
  APP_LOGIN_SUBTITLE,
  IS_PARENT_APP,
} from "../../src/config/appVariant";
import { useAppUpdate } from "../../src/updates/AppUpdateContext";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import { theme } from "../../src/components/RoleScreenScaffold";

export default function MobileLoginScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signIn, selectMembership, signOut, sessionExpiredMessage, clearExpiredNotice } = useMobileAuth();
  const { installedVersion, updateAvailable, openUpdateModal } = useAppUpdate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const hostDisplay = API_BASE.replace(/^https?:\/\//, "").replace(/\/api\/v1\/?$/, "");

  const handleSignIn = async () => {
    setError("");
    clearExpiredNotice();
    if (!email.trim() || !password) {
      setError("Enter both your registered email and password.");
      return;
    }
    setBusy(true);
    try {
      const data = await signIn(email.trim(), password);
      const mode = resolveMobileMode(data.active_membership?.role_category);

      if (IS_PARENT_APP) {
        if (mode === "GUARDIAN") {
          router.replace("/(guardian)/home");
          return;
        }
        const guardianMembership = (data.memberships || []).find(
          (m) =>
            resolveMobileMode(m.role_category) === "GUARDIAN" &&
            m.status === "ACTIVE" &&
            m.institute_status === "ACTIVE",
        );
        if (guardianMembership) {
          await selectMembership(guardianMembership.id);
          router.replace("/(guardian)/home");
          return;
        }
        await signOut();
        setError(
          "This account is not registered as a Parent. Sign in with your Parent email or open the Tri - Edu Student app.",
        );
        return;
      }

      if (mode === "TEACHER") router.replace("/(teacher)/today");
      else if (mode === "STUDENT") router.replace("/(student)/today");
      else if (mode === "GUARDIAN") router.replace("/(guardian)/home");
      else router.replace("/(auth)/select-membership");
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Sign in failed. Verify your credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandBlock}>
            <View style={styles.logoMark}>
              <Text style={styles.logoText}>TE</Text>
            </View>
            <Text style={styles.appTitle}>{APP_DISPLAY_NAME}</Text>
            <Text style={styles.appSub}>{APP_LOGIN_SUBTITLE}</Text>
          </View>

          {updateAvailable ? (
            <TouchableOpacity style={styles.updatePill} onPress={openUpdateModal} activeOpacity={0.8}>
              <Ionicons name="cloud-download" size={16} color={theme.primary} />
              <Text style={styles.updatePillText}>A newer version is ready · Tap to update</Text>
            </TouchableOpacity>
          ) : null}

          {sessionExpiredMessage ? (
            <View style={styles.warnBox}>
              <Ionicons name="alert-circle" size={17} color={theme.warning} />
              <Text style={styles.warnText}>{sessionExpiredMessage}</Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="close-circle" size={17} color={theme.live} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>Email address</Text>
              <View style={styles.inputRow}>
                <Ionicons name="mail-outline" size={18} color={theme.inkMuted} />
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  value={email}
                  onChangeText={setEmail}
                  placeholder={APP_EMAIL_PLACEHOLDER}
                  placeholderTextColor="#9CA3AF"
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.inputRow}>
                <Ionicons name="lock-closed-outline" size={18} color={theme.inkMuted} />
                <TextInput
                  style={styles.input}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  placeholderTextColor="#9CA3AF"
                  onSubmitEditing={handleSignIn}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)} hitSlop={10}>
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={19}
                    color={theme.inkMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.82}
              disabled={busy}
              onPress={handleSignIn}
              style={[styles.signInBtn, busy ? { opacity: 0.65 } : null]}
            >
              <Text style={styles.signInText}>{busy ? "Signing in..." : "Continue"}</Text>
              {!busy ? <Ionicons name="arrow-forward" size={17} color="#FFFFFF" /> : null}
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <View style={styles.serverRow}>
              <Ionicons name="shield-checkmark" size={14} color={theme.success} />
              <Text style={styles.serverText}>
                {hostDisplay} · v{installedVersion}
                {IS_PARENT_APP ? " · Parent" : ""}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.surface },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 26,
    paddingVertical: 36,
    gap: 22,
  },
  brandBlock: { alignItems: "flex-start", gap: 6 },
  logoMark: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  logoText: { color: "#FFFFFF", fontSize: 17, fontWeight: "800", letterSpacing: 0.5 },
  appTitle: { fontSize: 27, fontWeight: "800", color: theme.ink, letterSpacing: -0.5 },
  appSub: { fontSize: 14.5, color: theme.inkSecondary, lineHeight: 21 },

  updatePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  updatePillText: { fontSize: 13, fontWeight: "600", color: theme.primary, flex: 1 },

  form: { gap: 16 },
  field: { gap: 7 },
  label: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  inputRow: {
    height: 50,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: theme.bg,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, color: theme.ink },
  signInBtn: {
    height: 52,
    backgroundColor: theme.primary,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 6,
  },
  signInText: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "700" },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: theme.liveSoft,
    padding: 13,
    borderRadius: 12,
  },
  errorText: { flex: 1, color: theme.live, fontSize: 13.5, lineHeight: 19 },
  warnBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: theme.warningSoft,
    padding: 13,
    borderRadius: 12,
  },
  warnText: { flex: 1, color: theme.warning, fontSize: 13.5, lineHeight: 19 },

  footer: { alignItems: "center", marginTop: 18 },
  serverRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  serverText: { fontSize: 12, color: theme.inkMuted, fontWeight: "500" },
});
