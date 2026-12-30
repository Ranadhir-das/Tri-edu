import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { API_BASE, useMobileAuth } from "../../src/auth/AuthContext";
import { MobileApiError } from "../../src/api/client";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";
import { theme } from "../../src/components/RoleScreenScaffold";

export default function MobileLoginScreen() {
  const router = useRouter();
  const { signIn, sessionExpiredMessage, clearExpiredNotice } = useMobileAuth();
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
      if (mode === "TEACHER") router.replace("/(teacher)/today");
      else if (mode === "STUDENT") router.replace("/(student)/today");
      else if (mode === "GUARDIAN") router.replace("/(guardian)/home");
      else router.replace("/(auth)/select-membership");
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Authentication failed. Check credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Editorial Brand Hero */}
          <View style={styles.heroBlock}>
            <View style={styles.brandRow}>
              <View style={styles.crest}>
                <Text style={styles.crestText}>TE</Text>
                <View style={styles.crestDot} />
              </View>
              <View>
                <Text style={styles.brandName}>Tri - Edu</Text>
                <Text style={styles.brandTag}>Student, Faculty &amp; Guardian Campus</Text>
              </View>
            </View>

            <Text style={styles.heroHeadline}>
              Live classrooms, study notes, exams, and progress in one calm place.
            </Text>

            <View style={styles.highlightRow}>
              <View style={styles.highlightChip}>
                <Text style={styles.highlightChipText}>Live WebRTC Classes</Text>
              </View>
              <View style={styles.highlightChip}>
                <Text style={styles.highlightChipText}>Offline Study PDFs</Text>
              </View>
              <View style={styles.highlightChip}>
                <Text style={styles.highlightChipText}>Timed Exams</Text>
              </View>
            </View>
          </View>

          {/* Sign-In Surface */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Sign in to your account</Text>
              <Text style={styles.cardSub}>Use your coaching institute email and password.</Text>
            </View>

            {sessionExpiredMessage ? (
              <View style={styles.warnBox}>
                <Text style={styles.warnText}>{sessionExpiredMessage}</Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email address</Text>
              <TextInput
                style={styles.input}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                placeholder="student@institute.org"
                placeholderTextColor={theme.inkMuted}
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Password</Text>
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Text style={styles.toggleText}>{showPassword ? "Hide" : "Show"}</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.input}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
                placeholderTextColor={theme.inkMuted}
                onSubmitEditing={handleSignIn}
              />
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.85}
              disabled={busy}
              onPress={handleSignIn}
              style={[styles.signInBtn, busy ? { opacity: 0.65 } : null]}
            >
              <Text style={styles.signInBtnText}>{busy ? "Signing in..." : "Sign In"}</Text>
            </TouchableOpacity>
          </View>

          {/* Footer Connection & Security Stamp */}
          <View style={styles.footer}>
            <View style={styles.serverPill}>
              <View style={styles.onlineDot} />
              <Text style={styles.serverText}>{hostDisplay}</Text>
            </View>
            <Text style={styles.securityNote}>
              Credentials are stored strictly in hardware-backed device storage.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.canvas,
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 28,
    gap: 20,
  },
  heroBlock: { gap: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  crest: {
    width: 48,
    height: 48,
    borderRadius: 13,
    backgroundColor: theme.pine,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  crestText: { color: theme.canvas, fontSize: 18, fontWeight: "800", letterSpacing: 0.6 },
  crestDot: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: theme.terracotta,
  },
  brandName: { fontSize: 22, fontWeight: "800", color: theme.ink, letterSpacing: -0.3 },
  brandTag: { fontSize: 12.5, color: theme.inkSecondary, marginTop: 1 },
  heroHeadline: {
    fontSize: 17,
    lineHeight: 24,
    color: theme.ink,
    fontWeight: "500",
  },
  highlightRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  highlightChip: {
    backgroundColor: theme.linen,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  highlightChipText: { fontSize: 11.5, fontWeight: "600", color: theme.pine },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 18,
    padding: 20,
    gap: 14,
    elevation: 2,
  },
  cardHeader: { gap: 3 },
  cardTitle: { fontSize: 18, fontWeight: "700", color: theme.ink },
  cardSub: { fontSize: 13, color: theme.inkSecondary },
  fieldGroup: { gap: 6 },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { fontSize: 12.5, fontWeight: "600", color: theme.ink },
  toggleText: { fontSize: 12, fontWeight: "700", color: theme.pine },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 14,
    fontSize: 15,
    color: theme.ink,
    backgroundColor: theme.surfaceSubtle,
  },
  signInBtn: {
    minHeight: 50,
    backgroundColor: theme.pine,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  signInBtnText: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "700", letterSpacing: 0.2 },
  errorBox: {
    backgroundColor: theme.dangerSoft,
    borderWidth: 1,
    borderColor: theme.dangerBorder,
    padding: 12,
    borderRadius: 10,
  },
  errorText: { color: theme.danger, fontSize: 13, lineHeight: 18 },
  warnBox: {
    backgroundColor: theme.terracottaSoft,
    borderWidth: 1,
    borderColor: theme.terracottaBorder,
    padding: 12,
    borderRadius: 10,
  },
  warnText: { color: theme.terracotta, fontSize: 13, lineHeight: 18 },
  footer: { alignItems: "center", gap: 6, marginTop: 4 },
  serverPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.linen,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  onlineDot: { width: 7, height: 7, borderRadius: 99, backgroundColor: theme.pine },
  serverText: { fontSize: 11.5, fontWeight: "600", color: theme.inkSecondary },
  securityNote: { fontSize: 11, color: theme.inkMuted, textAlign: "center" },
});
