import React, { useEffect } from "react";
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { MobileAuthProvider, useMobileAuth } from "../src/auth/AuthContext";
import { evaluateDeepLink } from "../src/security/deepLinkGuard";

function DeepLinkGuardLayer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, mode, loading } = useMobileAuth();

  useEffect(() => {
    if (loading || !pathname || pathname === "/") return;
    if (pathname.startsWith("/login") || pathname.startsWith("/select-membership")) return;
    const decision = evaluateDeepLink(pathname, {
      isAuthenticated: Boolean(me),
      activeMode: mode,
    });
    if (!decision.allowed) {
      router.replace(me ? "/(auth)/select-membership" : "/(auth)/login");
    }
  }, [loading, pathname, me, mode, router]);

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <MobileAuthProvider>
      <StatusBar style="dark" />
      <DeepLinkGuardLayer>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F6F5F0" } }} />
      </DeepLinkGuardLayer>
    </MobileAuthProvider>
  );
}
