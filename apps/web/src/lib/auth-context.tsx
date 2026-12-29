"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, ApiClientError, setCsrfTokenHint } from "./api";

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  phone_e164: string | null;
  is_active: boolean;
  is_email_verified: boolean;
  is_platform_superadmin: boolean;
  is_platform_support: boolean;
  mfa_enabled: boolean;
  last_login: string | null;
  created_at: string;
}

export interface MembershipSummary {
  id: string;
  institute_id: string;
  institute_name: string;
  institute_slug: string;
  institute_status: string;
  role_id: string;
  role_code: string;
  role_name: string;
  role_category: string;
  all_branches_access: boolean;
  branch_ids: string[];
  status: string;
  permissions: string[];
}

export interface MePayload {
  user: UserSummary;
  session_id: string;
  mfa_verified: boolean;
  active_membership: MembershipSummary | null;
  memberships: MembershipSummary[];
}

interface AuthContextValue {
  me: MePayload | null;
  loading: boolean;
  refreshMe: () => Promise<MePayload | null>;
  selectMembership: (membershipId: string) => Promise<MePayload>;
  logout: () => Promise<void>;
  hasPermission: (codename: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MePayload | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async (): Promise<MePayload | null> => {
    try {
      const res = await apiRequest<{ data: MePayload }>("/api/v1/me/");
      setMe(res.data);
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        setMe(null);
        return null;
      }
      setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ data: MePayload }>("/api/v1/me/");
        if (active) setMe(res.data);
      } catch {
        if (active) setMe(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectMembership = useCallback(async (membershipId: string): Promise<MePayload> => {
    const res = await apiRequest<{ data: MePayload }>("/api/v1/auth/select-membership", {
      method: "POST",
      body: { membership_id: membershipId },
    });
    setMe(res.data);
    return res.data;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setCsrfTokenHint(null);
      setMe(null);
    }
  }, []);

  const hasPermission = useCallback(
    (codename: string): boolean => {
      if (!me?.active_membership) return false;
      return me.active_membership.permissions.includes(codename);
    },
    [me],
  );

  return (
    <AuthContext.Provider value={{ me, loading, refreshMe, selectMembership, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
