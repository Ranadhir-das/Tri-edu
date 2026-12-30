import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Tri - Edu",
  slug: "tri-edu",
  scheme: "triedu",
  version: "1.0.2",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.triedu.student",
  },
  android: {
    package: "com.triedu.student",
    versionCode: 3,
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#1D4ED8",
    },
    permissions: [
      "INTERNET",
      "ACCESS_NETWORK_STATE",
      "CAMERA",
      "RECORD_AUDIO",
      "MODIFY_AUDIO_SETTINGS",
    ],
  },
  plugins: ["expo-router", "expo-secure-store"],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
