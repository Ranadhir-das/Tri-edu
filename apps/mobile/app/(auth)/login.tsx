import React, { useState } from "react";
import { SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { colors, radii, spacing } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileApiError } from "../../src/api/client";
import { resolveMobileMode } from "../../src/security/deepLinkGuard";

export default function MobileLoginScreen() {
  const router = useRouter();
  const { signIn, sessionExpiredMessage, clearExpiredNotice } = useMobileAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSignIn = async () => {
    setError("");
    clearExpiredNotice();
    setBusy(true);
    try {
      const data = await signIn(email.trim(), password);
      const mode = resolveMobileMode(data.active_membership?.role_category);
      if (mode === "TEACHER") router.replace("/(teacher)/today");
      else if (mode === "STUDENT") router.replace("/(student)/today");
      else if (mode === "GUARDIAN") router.replace("/(guardian)/home");
      else router.replace("/(auth)/select-membership");
    } catch (err) {
      setError(err instanceof MobileApiError ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.brand}>EdTech Platform</Text>
        <Text style={styles.heading}>Sign in to Mobile</Text>
        <Text style={styles.sub}>Teacher, Student, and Verified Guardian access.</Text>

        {sessionExpiredMessage ? <Text style={styles.warn}>{sessionExpiredMessage}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Text style={styles.label}>Email</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          placeholder="name@institute.org"
        />

        <Text style={styles.label}>Password</Text>
        <TextInput
          style={styles.input}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          placeholder="Enter password"
        />

        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={handleSignIn}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{busy ? "Signing in..." : "Sign In"}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas, justifyContent: "center", padding: spacing[4] },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[5],
    gap: spacing[3],
  },
  brand: { fontSize: 12, fontWeight: "700", color: colors.teal700, textTransform: "uppercase" },
  heading: { fontSize: 22, fontWeight: "600", color: colors.textPrimary },
  sub: { fontSize: 14, color: colors.textSecondary },
  label: { fontSize: 13, fontWeight: "500", color: colors.textPrimary },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[3],
    fontSize: 15,
    backgroundColor: "#FFFFFF",
  },
  button: {
    minHeight: 48,
    backgroundColor: colors.teal700,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing[2],
  },
  buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  error: {
    backgroundColor: colors.status.dangerBg,
    color: colors.status.dangerText,
    padding: spacing[3],
    borderRadius: radii.sm,
    fontSize: 13,
  },
  warn: {
    backgroundColor: colors.status.warningBg,
    color: colors.status.warningText,
    padding: spacing[3],
    borderRadius: radii.sm,
    fontSize: 13,
  },
});
