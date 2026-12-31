import React, { useEffect } from "react";
import { Stack, usePathname, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MobileAuthProvider, useMobileAuth } from "../src/auth/AuthContext";
import { AppUpdateProvider } from "../src/updates/AppUpdateContext";
import { FullScreenOverlayProvider } from "../src/components/FullScreenOverlayHost";
import { buildRoutePathFromSegments, evaluateDeepLink } from "../src/security/deepLinkGuard";

function DeepLinkGuardLayer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const segments = useSegments();
  const router = useRouter();
  const { me, mode, loading } = useMobileAuth();

  useEffect(() => {
    if (loading || !pathname || pathname === "/") return;
    if (pathname.startsWith("/login") || pathname.startsWith("/select-membership")) return;

    const routePath = buildRoutePathFromSegments(segments, pathname);
    if (routePath.startsWith("/(auth)")) return;

    const decision = evaluateDeepLink(routePath, {
      isAuthenticated: Boolean(me),
      activeMode: mode,
    });
    if (!decision.allowed) {
      router.replace(me ? "/(auth)/select-membership" : "/(auth)/login");
    }
  }, [loading, pathname, segments, me, mode, router]);

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MobileAuthProvider>
        <AppUpdateProvider>
          <FullScreenOverlayProvider>
            <StatusBar style="dark" />
            <DeepLinkGuardLayer>
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F6F6F4" } }} />
            </DeepLinkGuardLayer>
          </FullScreenOverlayProvider>
        </AppUpdateProvider>
      </MobileAuthProvider>
    </SafeAreaProvider>
  );
}
