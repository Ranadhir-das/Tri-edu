import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Modal,
  NativeModules,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { MobileApiClient, MobileResourceRow } from "../api/client";
import { bytesToBase64, CachedResourceRecord } from "../offline/resourceOfflineStore";
import { theme } from "./RoleScreenScaffold";

interface RenderedPdfPage {
  pageNumber: number;
  uri: string;
  width: number;
  height: number;
}

interface PdfRendererBridge {
  renderPdfBase64(pdfBase64: string, maxPages: number): Promise<{
    pageCount: number;
    pages: RenderedPdfPage[];
  }>;
  clearRenderedCache(): Promise<boolean>;
}

const pdfBridge = NativeModules.TriEduPdfRenderer as PdfRendererBridge | undefined;
const WebViewAny = WebView as unknown as React.ComponentType<Record<string, unknown>>;

function buildInAppPdfJsHtml(pdfBase64: string): string {
  const safeB64 = JSON.stringify(pdfBase64);
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=4,user-scalable=yes" />
  <style>
    body { margin: 0; padding: 12px; background: #ECEEF2; font-family: -apple-system, sans-serif; }
    #status { text-align: center; color: #4B5563; font-size: 13px; padding: 24px 12px; }
    canvas { display: block; width: 100%; height: auto; margin: 0 auto 12px auto; background: #fff; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
  <div id="status">Rendering PDF inside Tri - Edu...</div>
  <div id="pages"></div>
  <script>
    (async function() {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        var raw = atob(${safeB64});
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        var pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
        document.getElementById('status').style.display = 'none';
        var container = document.getElementById('pages');
        for (var p = 1; p <= Math.min(pdf.numPages, 40); p++) {
          var page = await pdf.getPage(p);
          var vp = page.getViewport({ scale: 1.8 });
          var canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          container.appendChild(canvas);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        }
      } catch (err) {
        document.getElementById('status').innerText = 'Unable to render PDF: ' + (err && err.message ? err.message : err);
      }
    })();
  </script>
</body>
</html>`;
}

export function InAppStudyReaderModal({
  visible,
  resource,
  cachedRecord,
  client,
  onClose,
}: {
  visible: boolean;
  resource: MobileResourceRow | null;
  cachedRecord: CachedResourceRecord | null;
  client: MobileApiClient | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pages, setPages] = useState<RenderedPdfPage[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [pdfFallbackHtml, setPdfFallbackHtml] = useState<string | null>(null);
  const [imageDataUri, setImageDataUri] = useState<string | null>(null);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);

  const screenWidth = Dimensions.get("window").width;
  const externalUrl = resource?.external_url?.trim() || "";
  const fileSummary = resource?.current_file_summary ?? null;
  const filename = (cachedRecord?.filename || fileSummary?.original_filename || "").toLowerCase();
  const isImageFile = /\.(png|jpg|jpeg|webp|gif)$/.test(filename);
  const isPdfFile = filename.endsWith(".pdf") || (!isImageFile && Boolean(fileSummary || cachedRecord));

  useEffect(() => {
    if (!visible || !resource) {
      setPages([]);
      setTotalPages(0);
      setPdfFallbackHtml(null);
      setImageDataUri(null);
      setError(null);
      setZoom(1);
      return;
    }

    if (externalUrl && !fileSummary && !cachedRecord) {
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    setPages([]);
    setPdfFallbackHtml(null);
    setImageDataUri(null);

    void (async () => {
      try {
        let base64Payload = cachedRecord?.payloadBase64 || "";
        if (!base64Payload) {
          if (!client || !fileSummary?.id) {
            throw new Error("Study material file is not available for download.");
          }
          const bytes = await client.downloadPrivateFileBytes(fileSummary.id);
          base64Payload = bytesToBase64(bytes);
        }

        if (!active) return;

        if (isImageFile) {
          const mime = filename.endsWith(".png")
            ? "image/png"
            : filename.endsWith(".webp")
              ? "image/webp"
              : "image/jpeg";
          setImageDataUri(`data:${mime};base64,${base64Payload}`);
          return;
        }

        if (isPdfFile) {
          if (pdfBridge) {
            try {
              const rendered = await pdfBridge.renderPdfBase64(base64Payload, 40);
              if (!active) return;
              if (rendered.pages.length > 0) {
                setPages(rendered.pages);
                setTotalPages(rendered.pageCount);
                return;
              }
            } catch {
              // Fall through to in-app WebView PDF.js renderer (never opens external browser)
            }
          }
          if (!active) return;
          setPdfFallbackHtml(buildInAppPdfJsHtml(base64Payload));
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not open study material inside the app.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [visible, resource, cachedRecord, client, externalUrl, fileSummary, isImageFile, isPdfFile, filename]);

  const cycleZoom = () => {
    setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1));
  };

  const pageWidth = Math.floor((screenWidth - 24) * zoom);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Crisp In-App Reader Toolbar */}
        <View style={styles.toolbar}>
          <TouchableOpacity onPress={onClose} style={styles.iconBtn} hitSlop={8}>
            <Ionicons name="close" size={21} color={theme.ink} />
          </TouchableOpacity>
          <View style={styles.titleWrap}>
            <Text style={styles.title} numberOfLines={1}>
              {resource?.title || "Study Material"}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {resource?.subject_name || ""}
              {totalPages > 0 ? ` · ${totalPages} page${totalPages > 1 ? "s" : ""}` : ""}
              {cachedRecord ? " · Offline" : ""}
            </Text>
          </View>
          {pages.length > 0 ? (
            <TouchableOpacity onPress={cycleZoom} style={styles.zoomBtn} hitSlop={8}>
              <Ionicons name="search" size={14} color={theme.primary} />
              <Text style={styles.zoomText}>{zoom}x</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Body: Strictly In-App Native PDF Pages, Native Image, or In-App WebView */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={styles.statusText}>Opening document in app...</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <View style={styles.errIcon}>
              <Ionicons name="document-text" size={24} color={theme.live} />
            </View>
            <Text style={styles.errTitle}>Unable to open document</Text>
            <Text style={styles.errMsg}>{error}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Close Reader</Text>
            </TouchableOpacity>
          </View>
        ) : imageDataUri ? (
          <ScrollView contentContainerStyle={styles.imgScroll} maximumZoomScale={3} minimumZoomScale={1}>
            <Image
              source={{ uri: imageDataUri }}
              style={{ width: screenWidth - 24, height: screenWidth * 1.25 }}
              resizeMode="contain"
            />
          </ScrollView>
        ) : pages.length > 0 ? (
          <FlatList
            data={pages}
            keyExtractor={(item) => String(item.pageNumber)}
            contentContainerStyle={styles.pdfList}
            renderItem={({ item }) => {
              const aspect = item.width > 0 ? item.height / item.width : 1.414;
              const pageHeight = Math.round(pageWidth * aspect);
              return (
                <ScrollView
                  horizontal={zoom > 1}
                  showsHorizontalScrollIndicator={zoom > 1}
                  style={styles.pageWrap}
                >
                  <View style={styles.pageCard}>
                    <Image
                      source={{ uri: item.uri }}
                      style={{ width: pageWidth, height: pageHeight, backgroundColor: "#FFFFFF" }}
                      resizeMode="contain"
                    />
                    <View style={styles.pageFooter}>
                      <Text style={styles.pageFooterText}>
                        Page {item.pageNumber} of {totalPages}
                      </Text>
                    </View>
                  </View>
                </ScrollView>
              );
            }}
          />
        ) : pdfFallbackHtml ? (
          <WebViewAny
            source={{ html: pdfFallbackHtml }}
            originWhitelist={["*"]}
            javaScriptEnabled
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={() => true}
            style={{ flex: 1, backgroundColor: "#ECEEF2" }}
          />
        ) : externalUrl ? (
          <WebViewAny
            source={{ uri: externalUrl }}
            originWhitelist={["*"]}
            javaScriptEnabled
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={() => true}
            style={{ flex: 1, backgroundColor: theme.bg }}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={theme.primary} />
              </View>
            )}
          />
        ) : (
          <View style={styles.center}>
            <Text style={styles.statusText}>No previewable document attached.</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#ECEEF2" },
  toolbar: {
    height: 54,
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  titleWrap: { flex: 1 },
  title: { fontSize: 14.5, fontWeight: "700", color: theme.ink },
  sub: { fontSize: 11.5, color: theme.inkMuted, marginTop: 1 },
  zoomBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  zoomText: { fontSize: 12, fontWeight: "700", color: theme.primary },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  statusText: { fontSize: 13.5, color: theme.inkSecondary },
  errIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.liveSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  errTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  errMsg: { fontSize: 12.5, color: theme.inkSecondary, textAlign: "center", lineHeight: 18 },
  closeBtn: {
    marginTop: 6,
    backgroundColor: theme.primary,
    borderRadius: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  closeBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  imgScroll: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 12 },
  pdfList: { padding: 12, gap: 12 },
  pageWrap: { width: "100%" },
  pageCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.border,
  },
  pageFooter: {
    backgroundColor: theme.surface,
    borderTopWidth: 1,
    borderTopColor: theme.borderLight,
    paddingVertical: 6,
    alignItems: "center",
  },
  pageFooterText: { fontSize: 11, fontWeight: "600", color: theme.inkMuted },
});
