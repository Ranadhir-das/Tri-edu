import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

interface OverlayEntry {
  id: string;
  node: React.ReactNode;
  onRequestClose: () => void;
}

interface FullScreenOverlayContextValue {
  mountOverlay: (entry: OverlayEntry) => void;
  unmountOverlay: (id: string) => void;
}

const FullScreenOverlayContext = createContext<FullScreenOverlayContextValue | null>(null);

/**
 * Renders full-screen protected views (offline PDF reader, live classroom) directly inside
 * the main Android Activity window instead of a separate React Native <Modal> Dialog window.
 *
 * Why this matters: Android's WindowManager.LayoutParams.FLAG_SECURE applies directly to
 * MainActivity's window and all child surfaces/WebViews, whereas separate Modal Dialog windows
 * do not automatically inherit FLAG_SECURE across all OEMs.
 */
export function FullScreenOverlayProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<OverlayEntry[]>([]);

  const mountOverlay = useCallback((entry: OverlayEntry) => {
    setEntries((prev) => {
      const idx = prev.findIndex((item) => item.id === entry.id);
      if (idx === -1) return [...prev, entry];
      const next = [...prev];
      next[idx] = entry;
      return next;
    });
  }, []);

  const unmountOverlay = useCallback((id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Intercept Android hardware back button for the top-most active overlay
  useEffect(() => {
    if (entries.length === 0) return;
    const top = entries[entries.length - 1];
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      top.onRequestClose();
      return true;
    });
    return () => sub.remove();
  }, [entries]);

  const ctxValue = useMemo(
    () => ({ mountOverlay, unmountOverlay }),
    [mountOverlay, unmountOverlay],
  );

  return (
    <FullScreenOverlayContext.Provider value={ctxValue}>
      <View style={styles.container}>
        {children}
        {entries.map((entry) => (
          <View key={entry.id} style={styles.overlayLayer} pointerEvents="auto">
            {entry.node}
          </View>
        ))}
      </View>
    </FullScreenOverlayContext.Provider>
  );
}

/**
 * Renders children in the root Activity overlay layer when visible=true.
 */
export function FullScreenOverlayPortal({
  id,
  visible,
  onRequestClose,
  children,
}: {
  id: string;
  visible: boolean;
  onRequestClose: () => void;
  children: React.ReactNode;
}) {
  const ctx = useContext(FullScreenOverlayContext);
  const closeRef = useRef(onRequestClose);
  closeRef.current = onRequestClose;

  useEffect(() => {
    if (!ctx) return;
    if (visible) {
      ctx.mountOverlay({
        id,
        node: children,
        onRequestClose: () => closeRef.current(),
      });
    } else {
      ctx.unmountOverlay(id);
    }
  }, [ctx, id, visible, children]);

  useEffect(() => {
    return () => {
      ctx?.unmountOverlay(id);
    };
  }, [ctx, id]);

  // Fallback if rendered outside provider (e.g. isolated test)
  if (!ctx && visible) {
    return <View style={styles.overlayLayer}>{children}</View>;
  }
  return null;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  overlayLayer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
  },
});
