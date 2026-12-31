export interface NativeScreenShieldBridge {
  enableProtection(lockKey: string): Promise<boolean>;
  disableProtection(lockKey: string): Promise<boolean>;
  isProtected(): Promise<boolean>;
}

/**
 * Reference-counted screen capture / recording shield controller.
 * Keeps Android FLAG_SECURE active as long as at least one protected surface
 * (such as the offline PDF study viewer or a live classroom) holds a lock.
 */
export class ScreenShieldController {
  private readonly locks = new Set<string>();
  private readonly getBridge: () => NativeScreenShieldBridge | null;

  constructor(getBridge: () => NativeScreenShieldBridge | null) {
    this.getBridge = getBridge;
  }

  async acquire(lockKey: string): Promise<boolean> {
    const key = lockKey.trim() || "default";
    this.locks.add(key);
    const bridge = this.getBridge();
    if (!bridge) return false;
    try {
      return await bridge.enableProtection(key);
    } catch {
      return false;
    }
  }

  async release(lockKey: string): Promise<boolean> {
    const key = lockKey.trim() || "default";
    this.locks.delete(key);
    const bridge = this.getBridge();
    if (!bridge) return this.locks.size > 0;
    try {
      return await bridge.disableProtection(key);
    } catch {
      return this.locks.size > 0;
    }
  }

  hasActiveLocks(): boolean {
    return this.locks.size > 0;
  }

  activeLockKeys(): string[] {
    return Array.from(this.locks);
  }
}

export function createNativeScreenShield(
  nativeModulesProvider: () => Record<string, unknown> | null | undefined,
): ScreenShieldController {
  return new ScreenShieldController(() => {
    const mods = nativeModulesProvider();
    const raw = mods?.TriEduScreenShield as Partial<NativeScreenShieldBridge> | undefined;
    if (
      raw &&
      typeof raw.enableProtection === "function" &&
      typeof raw.disableProtection === "function" &&
      typeof raw.isProtected === "function"
    ) {
      return raw as NativeScreenShieldBridge;
    }
    return null;
  });
}
