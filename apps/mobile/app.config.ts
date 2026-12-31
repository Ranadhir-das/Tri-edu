import type { ExpoConfig } from "expo/config";

const isParent = process.env.EXPO_PUBLIC_APP_VARIANT === "parent";

const config: ExpoConfig = {
  name: isParent ? "Tri - Edu Parent" : "Tri - Edu",
  slug: isParent ? "tri-edu-parent" : "tri-edu",
  scheme: isParent ? "trieduparent" : "triedu",
  version: isParent ? "1.1.0" : "1.1.1",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  ios: {
    supportsTablet: true,
    bundleIdentifier: isParent ? "com.triedu.parent" : "com.triedu.student",
  },
  android: {
    package: isParent ? "com.triedu.parent" : "com.triedu.student",
    versionCode: isParent ? 7 : 8,
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#1D4ED8",
    },
    permissions: isParent
      ? ["INTERNET", "ACCESS_NETWORK_STATE"]
      : [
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
