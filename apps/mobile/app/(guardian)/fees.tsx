import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileFeeLedgerPayload } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  theme,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianFeesScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<Array<{ id: string; student_membership_id: string; student_name: string }>>([]);
  const [selectedId, setSelectedId] = useState("");
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const rows = await client.getVerifiedWards().catch(() => []);
      setWards(rows);
      if (rows[0]) {
        setSelectedId(rows[0].student_membership_id);
        const f = await client.getWardFees(rows[0].student_membership_id).catch(() => null);
        setFees(f);
      }
    } finally {
      setRefreshing(false);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelect = async (id: string) => {
    setSelectedId(id);
    if (!client) return;
    const f = await client.getWardFees(id).catch(() => null);
    setFees(f);
  };

  return (
    <MobileScreenShell
      title="Fees"
      subtitle="Student fee balance & payment receipts"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={load}
      refreshing={refreshing}
    >
      {wards.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {wards.map((w) => {
            const active = selectedId === w.student_membership_id;
            return (
              <TouchableOpacity
                key={w.id}
                onPress={() => handleSelect(w.student_membership_id)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{w.student_name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {fees?.summary ? (
        <>
          <View style={styles.metricStrip}>
            <View style={styles.cell}>
              <Text style={styles.val}>{fees.summary.total_payable}</Text>
              <Text style={styles.lbl}>Payable ({fees.summary.currency})</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.success }]}>{fees.summary.total_paid}</Text>
              <Text style={styles.lbl}>Paid</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.warning }]}>{fees.summary.outstanding_balance}</Text>
              <Text style={styles.lbl}>Due</Text>
            </View>
          </View>

          <MobileSectionHeader title="Payment Receipts" count={fees.payments.length} />
          <View style={styles.listGroup}>
            {fees.payments.map((p, idx) => (
              <View key={p.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{p.receipt_number || "Receipt"}</Text>
                  <Text style={styles.meta}>
                    {p.payment_date} · {p.payment_method}
                  </Text>
                </View>
                <Text style={styles.amt}>
                  {p.currency} {p.amount}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <MobileEmptyCard
          icon="wallet"
          gateLabel="Fees"
          heading="No fee records"
          body="Fee agreements and receipts for your verified student appear here."
        />
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  chipRow: { gap: 7 },
  chip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontSize: 12, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  metricStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 14,
  },
  cell: { flex: 1, alignItems: "center", gap: 2 },
  val: { fontSize: 16, fontWeight: "800", color: theme.ink },
  lbl: { fontSize: 10.5, color: theme.inkMuted },
  div: { width: 1, height: 26, backgroundColor: theme.border },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { flexDirection: "row", alignItems: "center", padding: 13, gap: 8 },
  title: { fontSize: 13.5, fontWeight: "600", color: theme.ink },
  meta: { fontSize: 11.5, color: theme.inkMuted },
  amt: { fontSize: 14, fontWeight: "700", color: theme.ink },
});
