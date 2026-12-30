import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import { MobileApiClient, MobileApiError, MobileMePayload } from "../api/client";
import { createNativeVault } from "../security/secureStorage";
import { MobileRoleMode, resolveMobileMode } from "../security/deepLinkGuard";
import { sharedResourceOfflineStore } from "../offline/resourceOfflineStore";

export const API_BASE =
  process.env.EXPO_PUBLIC_API_BASE_URL || "https://tri-edu.teachermitra.com/api/v1";
export const WEB_APP_ORIGIN = API_BASE.replace(/\/api\/v1\/?$/, "");

interface MobileAuthContextValue {
  me: MobileMePayload | null;
  mode: MobileRoleMode | null;
  loading: boolean;
  sessionExpiredMessage: string | null;
  client: MobileApiClient | null;
  signIn: (email: string, password: string) => Promise<MobileMePayload>;
  selectMembership: (membershipId: string) => Promise<MobileMePayload>;
  signOut: () => Promise<void>;
  clearExpiredNotice: () => void;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function MobileAuthProvider({ children }: { children: React.ReactNode }) {
  const [client, setClient] = useState<MobileApiClient | null>(null);
  const [me, setMe] = useState<MobileMePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const vault = await createNativeVault();
      const api = new MobileApiClient(API_BASE, vault, () => {
        if (mounted) {
          setMe(null);
          setSessionExpiredMessage("Your session expired or was revoked. Please sign in again.");
        }
      });
      if (!mounted) return;
      setClient(api);
      const stored = await vault.read();
      if (stored) {
        try {
          const profile = await api.getMe();
          if (mounted) setMe(profile);
        } catch (err) {
          if (err instanceof MobileApiError && err.status === 401) {
            await vault.clearAll();
          }
          if (mounted) setMe(null);
        }
      }
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!client) throw new Error("Auth client initializing.");
      setSessionExpiredMessage(null);
      const platformType = Platform.OS === "ios" ? "MOBILE_IOS" : "MOBILE_ANDROID";
      const data = await client.login(email, password, platformType);
      setMe(data);
      return data;
    },
    [client],
  );

  const selectMembership = useCallback(
    async (membershipId: string) => {
      if (!client) throw new Error("Auth client initializing.");
      const data = await client.selectMembership(membershipId);
      if (data.user.id) {
        await sharedResourceOfflineStore.wipeAllExceptMembership(data.user.id, membershipId);
      }
      setMe(data);
      return data;
    },
    [client],
  );

  const signOut = useCallback(async () => {
    const uid = me?.user.id;
    try {
      if (client) await client.logout();
    } finally {
      if (uid) {
        await sharedResourceOfflineStore.wipeAllForAccount(uid);
      }
      setMe(null);
    }
  }, [client, me]);

  const mode = resolveMobileMode(me?.active_membership?.role_category);

  return (
    <MobileAuthContext.Provider
      value={{
        me,
        mode,
        loading,
        sessionExpiredMessage,
        client,
        signIn,
        selectMembership,
        signOut,
        clearExpiredNotice: () => setSessionExpiredMessage(null),
      }}
    >
      {children}
    </MobileAuthContext.Provider>
  );
}

export function useMobileAuth() {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) throw new Error("useMobileAuth must be used inside MobileAuthProvider");
  return ctx;
}
