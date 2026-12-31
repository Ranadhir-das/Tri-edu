import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  Modal,
  NativeEventEmitter,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_BASE } from "../auth/AuthContext";
import { APP_DISPLAY_NAME, APP_VARIANT, APP_VERSION, APP_VERSION_CODE, IS_PARENT_APP } from "../config/appVariant";
import {
  isForceUpdateRequired,
  isUpdateAvailable,
  MobileReleaseManifest,
} from "./versionCheck";

export { isForceUpdateRequired, isUpdateAvailable, type MobileReleaseManifest };

export interface UpdateProgressEvent {
  phase: "DOWNLOADING" | "VERIFYING" | "INSTALLING";
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

interface NativeAppUpdater {
  getInstalledVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>;
  canInstallPackages(): Promise<boolean>;
  openInstallPermissionSettings(): Promise<boolean>;
  downloadAndInstallUpdate(
    apkUrl: string,
    expectedSha256: string,
    fileName: string,
  ): Promise<{ status: "INSTALLER_LAUNCHED" | "PERMISSION_REQUIRED"; filePath?: string }>;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface AppUpdateContextValue {
  installedVersion: string;
  installedVersionCode: number;
  latestRelease: MobileReleaseManifest | null;
  updateAvailable: boolean;
  checking: boolean;
  lastCheckMessage: string;
  checkForUpdate: (interactive?: boolean) => Promise<void>;
  openUpdateModal: () => void;
}

const AppUpdateContext = createContext<AppUpdateContextValue>({
  installedVersion: APP_VERSION,
  installedVersionCode: APP_VERSION_CODE,
  latestRelease: null,
  updateAvailable: false,
  checking: false,
  lastCheckMessage: "",
  checkForUpdate: async () => {},
  openUpdateModal: () => {},
});

const accent = IS_PARENT_APP ? "#0F6B61" : "#1B439B";
const accentSoft = IS_PARENT_APP ? "#ECFDF5" : "#EEF2FF";

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [installedVersion, setInstalledVersion] = useState(APP_VERSION);
  const [installedVersionCode, setInstalledVersionCode] = useState(APP_VERSION_CODE);
  const [latestRelease, setLatestRelease] = useState<MobileReleaseManifest | null>(null);
  const [checking, setChecking] = useState(false);
  const [lastCheckMessage, setLastCheckMessage] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const dismissedCodeRef = useRef<number | null>(null);

  const nativeUpdater = (NativeModules.TriEduAppUpdater || null) as NativeAppUpdater | null;

  useEffect(() => {
    if (Platform.OS !== "android" || !nativeUpdater) return;
    void nativeUpdater
      .getInstalledVersion()
      .then((info) => {
        if (info?.versionName) setInstalledVersion(info.versionName);
        if (info?.versionCode) setInstalledVersionCode(Math.round(info.versionCode));
      })
      .catch(() => undefined);

    const emitter = new NativeEventEmitter(NativeModules.TriEduAppUpdater);
    const sub = emitter.addListener("TriEduUpdateProgress", (ev: unknown) => {
      if (ev && typeof ev === "object") {
        setProgress(ev as UpdateProgressEvent);
      }
    });
    return () => sub.remove();
  }, [nativeUpdater]);

  const checkForUpdate = useCallback(
    async (interactive = false) => {
      setChecking(true);
      setErrorMsg("");
      try {
        let currentCode = installedVersionCode;
        if (Platform.OS === "android" && nativeUpdater) {
          const info = await nativeUpdater.getInstalledVersion().catch(() => null);
          if (info?.versionCode) {
            currentCode = Math.round(info.versionCode);
            setInstalledVersionCode(currentCode);
          }
          if (info?.versionName) setInstalledVersion(info.versionName);
        }

        const resp = await fetch(`${API_BASE}/mobile/app-release?variant=${APP_VARIANT}`, {
          method: "GET",
          headers: { Accept: "application/json", "Cache-Control": "no-store" },
        });
        if (!resp.ok) {
          if (interactive) setLastCheckMessage("Could not reach update server.");
          return;
        }
        const json = (await resp.json()) as { data?: MobileReleaseManifest };
        const manifest = json.data || null;
        if (!manifest) return;

        setLatestRelease(manifest);
        const hasNew = isUpdateAvailable(currentCode, manifest);
        if (hasNew) {
          setLastCheckMessage(`Version ${manifest.latest_version} is ready`);
          if (interactive || dismissedCodeRef.current !== manifest.latest_version_code) {
            setModalVisible(true);
          }
        } else {
          setLastCheckMessage(`Up to date (v${installedVersion})`);
        }
      } catch {
        if (interactive) setLastCheckMessage("Offline — check again when connected.");
      } finally {
        setChecking(false);
      }
    },
    [installedVersionCode, installedVersion, nativeUpdater],
  );

  // Silent non-blocking update check shortly after launch
  useEffect(() => {
    const timer = setTimeout(() => {
      void checkForUpdate(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [checkForUpdate]);

  const handleStartInstall = async () => {
    if (!latestRelease) return;
    if (Platform.OS !== "android" || !nativeUpdater) {
      setErrorMsg("In-app APK installation is supported on Android devices.");
      return;
    }
    setInstalling(true);
    setErrorMsg("");
    setNeedsPermission(false);
    setProgress({ phase: "DOWNLOADING", percent: 0, downloadedBytes: 0, totalBytes: latestRelease.size_bytes || 0 });
    try {
      const fileName = `tri-edu-${APP_VARIANT}-v${latestRelease.latest_version}.apk`;
      const result = await nativeUpdater.downloadAndInstallUpdate(
        latestRelease.apk_url,
        latestRelease.sha256 || "",
        fileName,
      );
      if (result.status === "PERMISSION_REQUIRED") {
        setNeedsPermission(true);
        setProgress(null);
      } else {
        setModalVisible(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Download failed. Check your internet and retry.");
      setProgress(null);
    } finally {
      setInstalling(false);
    }
  };

  const handleOpenPermissionSettings = async () => {
    if (!nativeUpdater) return;
    try {
      await nativeUpdater.openInstallPermissionSettings();
    } catch {
      setErrorMsg("Open Android Settings → Apps → Special app access → Install unknown apps.");
    }
  };

  const updateAvailable = isUpdateAvailable(installedVersionCode, latestRelease);
  const forceRequired = isForceUpdateRequired(installedVersionCode, latestRelease);

  return (
    <AppUpdateContext.Provider
      value={{
        installedVersion,
        installedVersionCode,
        latestRelease,
        updateAvailable,
        checking,
        lastCheckMessage,
        checkForUpdate,
        openUpdateModal: () => setModalVisible(true),
      }}
    >
      {children}

      <Modal
        visible={modalVisible && Boolean(latestRelease)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!forceRequired && !installing) {
            if (latestRelease) dismissedCodeRef.current = latestRelease.latest_version_code;
            setModalVisible(false);
          }
        }}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
            <View style={styles.handle} />

            <View style={styles.headerRow}>
              <View style={[styles.iconCircle, { backgroundColor: accentSoft }]}>
                <Ionicons name="cloud-download" size={22} color={accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Update available</Text>
                <Text style={styles.subtitle}>
                  {APP_DISPLAY_NAME} v{latestRelease?.latest_version}
                  {latestRelease?.size_bytes ? ` · ${formatMb(latestRelease.size_bytes)}` : ""}
                </Text>
              </View>
            </View>

            {(latestRelease?.release_notes || []).length > 0 ? (
              <View style={styles.notesBox}>
                <Text style={styles.notesHeading}>What&apos;s new</Text>
                {(latestRelease?.release_notes || []).map((note, idx) => (
                  <View key={idx} style={styles.noteRow}>
                    <View style={[styles.bullet, { backgroundColor: accent }]} />
                    <Text style={styles.noteText}>{note}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {progress ? (
              <View style={styles.progressBox}>
                <View style={styles.progressTop}>
                  <Text style={styles.progressLabel}>
                    {progress.phase === "VERIFYING"
                      ? "Verifying security checksum..."
                      : progress.phase === "INSTALLING"
                        ? "Opening Android installer..."
                        : `Downloading update... ${progress.percent}%`}
                  </Text>
                  {progress.totalBytes > 0 && progress.phase === "DOWNLOADING" ? (
                    <Text style={styles.progressMeta}>
                      {formatMb(progress.downloadedBytes)} / {formatMb(progress.totalBytes)}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${progress.percent}%`, backgroundColor: accent }]} />
                </View>
              </View>
            ) : null}

            {needsPermission ? (
              <View style={styles.permBox}>
                <Text style={styles.permTitle}>One-time Android permission needed</Text>
                <Text style={styles.permText}>
                  Your update is downloaded and verified. Allow &quot;{APP_DISPLAY_NAME}&quot; to install updates once, then tap Install Now.
                </Text>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { marginTop: 8 }]}
                  onPress={handleOpenPermissionSettings}
                >
                  <Ionicons name="settings-outline" size={16} color="#14171A" />
                  <Text style={styles.secondaryBtnText}>Open Install Permission</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {errorMsg ? (
              <View style={styles.errBox}>
                <Ionicons name="alert-circle" size={16} color="#DC2626" />
                <Text style={styles.errText}>{errorMsg}</Text>
              </View>
            ) : null}

            <View style={styles.actions}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={installing}
                onPress={handleStartInstall}
                style={[styles.primaryBtn, { backgroundColor: accent }, installing ? { opacity: 0.65 } : null]}
              >
                <Ionicons name={needsPermission ? "checkmark-circle" : "download"} size={18} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  {installing
                    ? "Downloading..."
                    : needsPermission
                      ? "Install Update Now"
                      : `Download & Install v${latestRelease?.latest_version}`}
                </Text>
              </TouchableOpacity>

              {!forceRequired && !installing ? (
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    if (latestRelease) dismissedCodeRef.current = latestRelease.latest_version_code;
                    setModalVisible(false);
                  }}
                  style={styles.laterBtn}
                >
                  <Text style={styles.laterText}>Not now</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </AppUpdateContext.Provider>
  );
}

export function useAppUpdate() {
  return useContext(AppUpdateContext);
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(20, 23, 26, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 12,
    gap: 16,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D8DCE2",
    alignSelf: "center",
    marginBottom: 4,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 19, fontWeight: "700", color: "#14171A", letterSpacing: -0.3 },
  subtitle: { fontSize: 13.5, color: "#525866", marginTop: 2 },
  notesBox: {
    backgroundColor: "#F6F6F4",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  notesHeading: { fontSize: 12.5, fontWeight: "700", color: "#525866" },
  noteRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  noteText: { flex: 1, fontSize: 13.5, color: "#14171A", lineHeight: 19 },
  progressBox: { gap: 8 },
  progressTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressLabel: { fontSize: 13, fontWeight: "600", color: "#14171A" },
  progressMeta: { fontSize: 12, color: "#525866" },
  track: { height: 7, borderRadius: 4, backgroundColor: "#E8EAEF", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4 },
  permBox: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  permTitle: { fontSize: 13.5, fontWeight: "700", color: "#92400E" },
  permText: { fontSize: 13, color: "#78350F", lineHeight: 18 },
  secondaryBtn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryBtnText: { fontSize: 13.5, fontWeight: "600", color: "#14171A" },
  errBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
  },
  errText: { flex: 1, fontSize: 13, color: "#DC2626", lineHeight: 18 },
  actions: { gap: 8, marginTop: 4 },
  primaryBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryBtnText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  laterBtn: { height: 42, alignItems: "center", justifyContent: "center" },
  laterText: { fontSize: 14, fontWeight: "600", color: "#525866" },
});
