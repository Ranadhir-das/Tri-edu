import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../src/auth/AuthContext";
import { theme } from "../src/components/RoleScreenScaffold";

export default function MobileEntryIndex() {
  const router = useRouter();
  const { me, mode, loading } = useMobileAuth();

  useEffect(() => {
    if (loading) return;
    if (!me) {
      router.replace("/(auth)/login");
      return;
    }
    if (mode === "TEACHER") {
      router.replace("/(teacher)/today");
    } else if (mode === "STUDENT") {
      router.replace("/(student)/today");
    } else if (mode === "GUARDIAN") {
      router.replace("/(guardian)/home");
    } else {
      router.replace("/(auth)/select-membership");
    }
  }, [loading, me, mode, router]);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: theme.bg }}>
      <ActivityIndicator color={theme.primary} size="large" />
    </View>
  );
}
