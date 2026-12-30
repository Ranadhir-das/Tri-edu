import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Tri - Edu",
  slug: "tri-edu",
  scheme: "triedu",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.triedu.app.dev",
  },
  android: {
    package: "com.triedu.app.dev",
    adaptiveIcon: {
      backgroundColor: "#0F172A",
    },
  },
  plugins: ["expo-router", "expo-secure-store"],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
