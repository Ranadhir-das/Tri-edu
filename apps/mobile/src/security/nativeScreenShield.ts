import { useEffect } from "react";
import { NativeModules, Platform } from "react-native";
import { createNativeScreenShield } from "./screenShield";

export const screenShield = createNativeScreenShield(() =>
  Platform.OS === "android" ? (NativeModules as Record<string, unknown>) : null,
);

/**
 * Acquires Android OS-level FLAG_SECURE protection (blocks screenshots, screen recording,
 * casting, and task-switcher thumbnails) while `active` is true and releases cleanly on close/unmount.
 */
export function useScreenShield(active: boolean, lockKey: string): void {
  useEffect(() => {
    if (!active) return;
    void screenShield.acquire(lockKey);
    return () => {
      void screenShield.release(lockKey);
    };
  }, [active, lockKey]);
}
