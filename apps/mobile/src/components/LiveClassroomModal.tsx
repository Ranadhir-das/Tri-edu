import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import {
  MobileApiClient,
  MobileLiveChatMessage,
  MobileLiveJoinGrant,
  MobileLiveRoom,
} from "../api/client";
import { useMobileAuth, WEB_APP_ORIGIN } from "../auth/AuthContext";
import { useScreenShield } from "../security/nativeScreenShield";
import { FullScreenOverlayPortal } from "./FullScreenOverlayHost";
import { theme } from "./RoleScreenScaffold";

export function LiveClassroomModal({
  visible,
  room,
  grant,
  isHost,
  client,
  onLeave,
}: {
  visible: boolean;
  room: MobileLiveRoom | null;
  grant: MobileLiveJoinGrant | null;
  isHost: boolean;
  client: MobileApiClient | null;
  onLeave: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { me } = useMobileAuth();
  const webViewRef = useRef<{ postMessage: (msg: string) => void } | null>(null);
  const WebViewAny = WebView as unknown as React.ComponentType<Record<string, unknown>>;
  const [permissionsReady, setPermissionsReady] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [chatMessages, setChatMessages] = useState<MobileLiveChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [notice, setNotice] = useState("");

  // Enforce OS-level Android FLAG_SECURE (blocks screen recording, casting & screenshots)
  // for the entire duration of the live classroom session.
  useScreenShield(visible, "live-classroom");

  useEffect(() => {
    if (!visible) {
      setPermissionsReady(false);
      setHandRaised(false);
      setShowChat(false);
      setNotice("");
      return;
    }

    void (async () => {
      if (Platform.OS === "android") {
        try {
          await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          ]);
        } catch {
          // Allow joining in listen-only mode even if camera/mic denied
        }
      }
      setPermissionsReady(true);
    })();
  }, [visible]);

  const refreshChat = useCallback(async () => {
    if (!client || !room) return;
    try {
      const detail = await client.getLiveRoomDetail(room.id);
      setChatMessages(detail.chat_messages || []);
    } catch {
      // ignore transient network glitches
    }
  }, [client, room]);

  useEffect(() => {
    if (!visible || !room || !client) return;
    void refreshChat();
    const hb = setInterval(() => {
      void client.sendLivePresence(room.id, "HEARTBEAT").catch(() => undefined);
      void refreshChat();
    }, 15000);
    return () => clearInterval(hb);
  }, [visible, room, client, refreshChat]);

  const watermarkLabel = me?.user.email ? `Tri-Edu · ${me.user.email}` : "";

  const payloadJson =
    room && grant
      ? JSON.stringify({
          wsUrl: grant.ws_url,
          token: grant.token,
          livekitMode: grant.livekit_mode,
          isHost,
          roomTitle: room.title,
          canPublishAudio: isHost || room.student_mic_allowed,
          canPublishVideo: isHost,
          protectContent: !isHost,
          watermarkLabel: !isHost ? watermarkLabel : "",
        })
      : "";

  const injectedBeforeLoad = payloadJson
    ? `window.__TRIEDU_LIVE_JOIN__ = ${payloadJson}; true;`
    : "true;";

  const handleWebViewMessage = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as { type?: string };
      if (parsed.type === "EMBED_READY" && payloadJson) {
        webViewRef.current?.postMessage(payloadJson);
      }
    } catch {
      // ignore
    }
  };

  const handleToggleHand = async () => {
    if (!client || !room || isHost) return;
    const next = !handRaised;
    try {
      await client.toggleLiveHandRaise(room.id, next, next ? "Question from class" : "");
      setHandRaised(next);
      setNotice(next ? "Hand raised" : "Hand lowered");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not update hand");
    }
  };

  const handleSendChat = async () => {
    if (!client || !room || !chatDraft.trim()) return;
    try {
      await client.sendLiveChatMessage(room.id, chatDraft.trim());
      setChatDraft("");
      await refreshChat();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not send message");
    }
  };

  return (
    <FullScreenOverlayPortal id="live-classroom-overlay" visible={visible} onRequestClose={onLeave}>
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Live Studio Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>LIVE</Text>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.title} numberOfLines={1}>
              {room?.title || "Live Classroom"}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {room?.subject_name} · {room?.host_teacher_name} · Recording blocked
            </Text>
          </View>
          <TouchableOpacity onPress={onLeave} style={styles.leavePill}>
            <Ionicons name="exit" size={15} color="#FFFFFF" />
            <Text style={styles.leaveText}>Leave</Text>
          </TouchableOpacity>
        </View>

        {notice ? (
          <View style={styles.noticeBar}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        {/* Embedded Real WebRTC LiveKit Stage inside FLAG_SECURE Activity Window */}
        <View style={styles.stageWrap}>
          {permissionsReady && room && grant ? (
            <WebViewAny
              ref={webViewRef}
              source={{ uri: `${WEB_APP_ORIGIN}/live-embed` }}
              originWhitelist={["*"]}
              setSupportMultipleWindows={false}
              onShouldStartLoadWithRequest={(req: { url?: string }) =>
                !req.url || req.url.startsWith(WEB_APP_ORIGIN) || req.url.startsWith("about:")
              }
              injectedJavaScriptBeforeContentLoaded={injectedBeforeLoad}
              onMessage={(ev: WebViewMessageEvent) => handleWebViewMessage(ev.nativeEvent.data)}
              javaScriptEnabled
              domStorageEnabled
              mediaPlaybackRequiresUserAction={false}
              allowsInlineMediaPlayback
              mediaCapturePermissionGrantType="grant"
              style={styles.webview}
            />
          ) : (
            <View style={styles.stagePlaceholder}>
              <Ionicons name="videocam" size={28} color="#9CA3AF" />
              <Text style={styles.placeholderText}>Preparing camera, audio &amp; LiveKit stream...</Text>
            </View>
          )}
        </View>

        {/* Expandable Class Chat Drawer */}
        {showChat && room?.chat_enabled ? (
          <View style={styles.chatDrawer}>
            <View style={styles.chatHeader}>
              <Text style={styles.chatTitle}>Class Chat ({chatMessages.length})</Text>
              <TouchableOpacity onPress={() => setShowChat(false)} hitSlop={8}>
                <Ionicons name="close" size={18} color="#D1D5DB" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.chatScroll} contentContainerStyle={{ gap: 6 }}>
              {chatMessages.length === 0 ? (
                <Text style={styles.chatEmpty}>No messages yet.</Text>
              ) : (
                chatMessages.slice(-15).map((m) => (
                  <View key={m.id} style={styles.chatBubble}>
                    <Text style={styles.chatSender}>{m.sender_name}</Text>
                    <Text style={styles.chatBody}>
                      {m.is_deleted ? "Message removed by moderator" : m.body}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
            <View style={styles.chatInputRow}>
              <TextInput
                value={chatDraft}
                onChangeText={setChatDraft}
                placeholder="Ask a doubt..."
                placeholderTextColor="#9CA3AF"
                style={styles.chatInput}
              />
              <TouchableOpacity onPress={handleSendChat} style={styles.sendBtn}>
                <Ionicons name="send" size={15} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Compact Native Bottom Action Bar */}
        <View style={styles.bottomDock}>
          {!isHost ? (
            <TouchableOpacity
              onPress={handleToggleHand}
              style={[styles.dockBtn, handRaised ? styles.dockBtnActive : null]}
            >
              <Ionicons name="hand-right" size={18} color="#FFFFFF" />
              <Text style={styles.dockLabel}>{handRaised ? "Hand Up" : "Raise Hand"}</Text>
            </TouchableOpacity>
          ) : null}

          {room?.chat_enabled ? (
            <TouchableOpacity
              onPress={() => {
                setShowChat((v) => !v);
                void refreshChat();
              }}
              style={[styles.dockBtn, showChat ? styles.dockBtnActive : null]}
            >
              <Ionicons name="chatbubbles" size={18} color="#FFFFFF" />
              <Text style={styles.dockLabel}>Chat ({chatMessages.length})</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity onPress={onLeave} style={[styles.dockBtn, styles.dockLeave]}>
            <Ionicons name="call" size={18} color="#FFFFFF" />
            <Text style={styles.dockLabel}>End / Leave</Text>
          </TouchableOpacity>
        </View>
      </View>
    </FullScreenOverlayPortal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0F1115" },
  topBar: {
    height: 54,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#161920",
    borderBottomWidth: 1,
    borderBottomColor: "#262B36",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(220, 38, 38, 0.2)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.live },
  liveBadgeText: { color: "#FCA5A5", fontSize: 10.5, fontWeight: "800" },
  titleCol: { flex: 1 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sub: { color: "#9CA3AF", fontSize: 11.5 },
  leavePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.live,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  leaveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  noticeBar: {
    backgroundColor: "#1E293B",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  noticeText: { color: "#93C5FD", fontSize: 12, fontWeight: "600" },

  stageWrap: { flex: 1, backgroundColor: "#0F1115" },
  webview: { flex: 1, backgroundColor: "#0F1115" },
  stagePlaceholder: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  placeholderText: { color: "#9CA3AF", fontSize: 13 },

  chatDrawer: {
    height: 240,
    backgroundColor: "#161920",
    borderTopWidth: 1,
    borderTopColor: "#262B36",
    padding: 12,
    gap: 8,
  },
  chatHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chatTitle: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  chatScroll: { flex: 1 },
  chatEmpty: { color: "#9CA3AF", fontSize: 12 },
  chatBubble: {
    backgroundColor: "#1F2430",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 2,
  },
  chatSender: { color: "#93C5FD", fontSize: 11, fontWeight: "700" },
  chatBody: { color: "#F3F4F6", fontSize: 12.5 },
  chatInputRow: { flexDirection: "row", gap: 8 },
  chatInput: {
    flex: 1,
    height: 38,
    backgroundColor: "#0F1115",
    borderWidth: 1,
    borderColor: "#333A48",
    borderRadius: 8,
    paddingHorizontal: 10,
    color: "#FFFFFF",
    fontSize: 13,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  bottomDock: {
    height: 60,
    backgroundColor: "#161920",
    borderTopWidth: 1,
    borderTopColor: "#262B36",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 12,
    gap: 8,
  },
  dockBtn: {
    flex: 1,
    height: 40,
    borderRadius: 9,
    backgroundColor: "#232836",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  dockBtnActive: { backgroundColor: theme.primary },
  dockLeave: { backgroundColor: theme.live },
  dockLabel: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
});
