import { describe, expect, it, vi } from "vitest";
import {
  createNativeScreenShield,
  NativeScreenShieldBridge,
  ScreenShieldController,
} from "../security/screenShield";

function makeMockBridge(): NativeScreenShieldBridge & {
  active: Set<string>;
  enableProtection: ReturnType<typeof vi.fn>;
  disableProtection: ReturnType<typeof vi.fn>;
  isProtected: ReturnType<typeof vi.fn>;
} {
  const active = new Set<string>();
  return {
    active,
    enableProtection: vi.fn(async (key: string) => {
      active.add(key);
      return true;
    }),
    disableProtection: vi.fn(async (key: string) => {
      active.delete(key);
      return active.size > 0;
    }),
    isProtected: vi.fn(async () => active.size > 0),
  };
}

describe("Android FLAG_SECURE ScreenShieldController", () => {
  it("enables and releases FLAG_SECURE cleanly for offline PDF viewer", async () => {
    const bridge = makeMockBridge();
    const ctrl = new ScreenShieldController(() => bridge);

    expect(ctrl.hasActiveLocks()).toBe(false);
    await expect(ctrl.acquire("offline-pdf-reader")).resolves.toBe(true);
    expect(bridge.enableProtection).toHaveBeenCalledWith("offline-pdf-reader");
    expect(ctrl.hasActiveLocks()).toBe(true);

    await expect(ctrl.release("offline-pdf-reader")).resolves.toBe(false);
    expect(bridge.disableProtection).toHaveBeenCalledWith("offline-pdf-reader");
    expect(ctrl.hasActiveLocks()).toBe(false);
  });

  it("keeps FLAG_SECURE active when PDF reader and live classroom overlap", async () => {
    const bridge = makeMockBridge();
    const ctrl = new ScreenShieldController(() => bridge);

    await ctrl.acquire("offline-pdf-reader");
    await ctrl.acquire("live-classroom");
    expect(ctrl.activeLockKeys()).toEqual(["offline-pdf-reader", "live-classroom"]);

    // Closing PDF reader while live classroom is still open must retain protection
    await expect(ctrl.release("offline-pdf-reader")).resolves.toBe(true);
    expect(ctrl.hasActiveLocks()).toBe(true);
    expect(bridge.active.has("live-classroom")).toBe(true);

    // Leaving live classroom releases the final lock
    await expect(ctrl.release("live-classroom")).resolves.toBe(false);
    expect(ctrl.hasActiveLocks()).toBe(false);
  });

  it("handles missing native module gracefully outside Android", async () => {
    const ctrl = createNativeScreenShield(() => ({}));
    await expect(ctrl.acquire("live-classroom")).resolves.toBe(false);
    expect(ctrl.hasActiveLocks()).toBe(true);
    await expect(ctrl.release("live-classroom")).resolves.toBe(false);
    expect(ctrl.hasActiveLocks()).toBe(false);
  });
});
