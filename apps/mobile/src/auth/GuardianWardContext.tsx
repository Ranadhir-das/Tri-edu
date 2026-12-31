import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useMobileAuth } from "./AuthContext";
import { MobileVerifiedWard } from "../api/client";

interface GuardianWardContextValue {
  wards: MobileVerifiedWard[];
  selectedWardId: string;
  selectedWard: MobileVerifiedWard | null;
  setSelectedWardId: (id: string) => void;
  unreadNoticeCount: number;
  setUnreadNoticeCount: (count: number) => void;
  loadingWards: boolean;
  refreshWardsAndInboxCount: () => Promise<void>;
}

const GuardianWardContext = createContext<GuardianWardContextValue>({
  wards: [],
  selectedWardId: "",
  selectedWard: null,
  setSelectedWardId: () => {},
  unreadNoticeCount: 0,
  setUnreadNoticeCount: () => {},
  loadingWards: false,
  refreshWardsAndInboxCount: async () => {},
});

export function GuardianWardProvider({ children }: { children: React.ReactNode }) {
  const { client, me } = useMobileAuth();
  const [wards, setWards] = useState<MobileVerifiedWard[]>([]);
  const [selectedWardId, setSelectedWardId] = useState("");
  const [unreadNoticeCount, setUnreadNoticeCount] = useState(0);
  const [loadingWards, setLoadingWards] = useState(false);

  const refreshWardsAndInboxCount = useCallback(async () => {
    if (!client) return;
    setLoadingWards(true);
    try {
      const [rows, inbox] = await Promise.all([
        client.getVerifiedWards().catch(() => [] as MobileVerifiedWard[]),
        client.getInbox().catch(() => ({ unread_count: 0, notifications: [] })),
      ]);
      setWards(rows);
      setUnreadNoticeCount(inbox.unread_count ?? 0);
      setSelectedWardId((prev) => {
        if (prev && rows.some((w) => w.student_membership_id === prev)) return prev;
        return rows[0]?.student_membership_id || "";
      });
    } finally {
      setLoadingWards(false);
    }
  }, [client]);

  useEffect(() => {
    void refreshWardsAndInboxCount();
  }, [refreshWardsAndInboxCount, me?.active_membership?.id]);

  const selectedWard = wards.find((w) => w.student_membership_id === selectedWardId) || wards[0] || null;

  return (
    <GuardianWardContext.Provider
      value={{
        wards,
        selectedWardId: selectedWard?.student_membership_id || "",
        selectedWard,
        setSelectedWardId,
        unreadNoticeCount,
        setUnreadNoticeCount,
        loadingWards,
        refreshWardsAndInboxCount,
      }}
    >
      {children}
    </GuardianWardContext.Provider>
  );
}

export function useGuardianWards() {
  return useContext(GuardianWardContext);
}
