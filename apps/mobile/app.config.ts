import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "EdTech Platform",
  slug: "edtech-platform",
  scheme: "edtechplatform",
  version: "0.1.0",
  orientation: "portrait",
  userInterfaceStyle: "light",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.edtechplatform.app.dev",
  },
  android: {
    package: "com.edtechplatform.app.dev",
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
