import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { MobileFeeLedgerPayload } from "../../src/api/client";
import {
  MobileDetailSheet,
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatFullDate,
  formatMoney,
  getInitials,
} from "../../src/utils/formatters";

type PaymentItem = MobileFeeLedgerPayload["payments"][number];

export default function GuardianFeesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWard, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } =
    useGuardianWards();
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
  const [activePayment, setActivePayment] = useState<PaymentItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadFees = useCallback(
    async (wardId: string) => {
      if (!client || !wardId) {
        setFees(null);
        return;
      }
      const f = await client.getWardFees(wardId).catch(() => null);
      setFees(f);
    },
    [client],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshWardsAndInboxCount();
      if (selectedWardId) await loadFees(selectedWardId);
    } finally {
      setRefreshing(false);
    }
  }, [refreshWardsAndInboxCount, selectedWardId, loadFees]);

  useEffect(() => {
    void loadFees(selectedWardId);
  }, [selectedWardId, loadFees]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const allInstallments = (fees?.agreements || []).flatMap((agr) =>
    (agr.installments || []).map((inst) => ({ ...inst, planName: agr.plan_name_snapshot })),
  );
  const dueNum = Number(fees?.summary?.outstanding_balance || 0);

  return (
    <MobileScreenShell
      title="Fees"
      subtitle={selectedWard ? cleanDisplayName(selectedWard.student_name) : "Fee schedule & receipts"}
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={onRefresh}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Open profile"
          onPress={() => router.push("/(guardian)/more")}
          style={styles.avatarBtn}
        >
          <Text style={styles.avatarBtnText}>{getInitials(me?.user.full_name, "P")}</Text>
        </TouchableOpacity>
      }
    >
      {wards.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {wards.map((w) => {
            const active = selectedWardId === w.student_membership_id;
            return (
              <TouchableOpacity
                key={w.id}
                onPress={() => setSelectedWardId(w.student_membership_id)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                  {cleanDisplayName(w.student_name)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {fees?.summary ? (
        <>
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>Remaining balance</Text>
            <Text style={[styles.balanceBig, { color: dueNum > 0 ? theme.ink : theme.success }]}>
              {dueNum > 0 ? formatMoney(dueNum, fees.summary.currency) : "All Paid"}
            </Text>
            <View style={styles.balanceFooter}>
              <Text style={styles.balanceSub}>
                Total {formatMoney(fees.summary.total_payable, fees.summary.currency)}
              </Text>
              <Text style={[styles.balanceSub, { color: theme.success, fontWeight: "700" }]}>
                Paid {formatMoney(fees.summary.total_paid, fees.summary.currency)}
              </Text>
            </View>
          </View>

          {allInstallments.length > 0 ? (
            <>
              <MobileSectionHeader title="Installments" count={allInstallments.length} />
              <View style={styles.cardList}>
                {allInstallments.map((inst, idx) => {
                  const bal = Number(inst.balance || 0);
                  const isOverdue = bal > 0 && inst.due_date < todayIso;
                  return (
                    <View key={inst.id} style={[styles.row, idx > 0 ? styles.rowDivider : null]}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.title} numberOfLines={1}>
                          {inst.label}
                        </Text>
                        <MobileStatusPill
                          label={isOverdue ? "Overdue" : formatFriendlyStatus(inst.status)}
                          tone={
                            inst.status === "PAID"
                              ? "success"
                              : isOverdue
                                ? "live"
                                : inst.status === "PARTIAL"
                                  ? "warning"
                                  : "neutral"
                          }
                        />
                      </View>
                      <Text style={styles.meta}>
                        Due {formatFullDate(inst.due_date)} · Paid{" "}
                        {formatMoney(inst.amount_paid, fees.summary?.currency)} of{" "}
                        {formatMoney(inst.amount_due, fees.summary?.currency)}
                      </Text>
                      {bal > 0 ? (
                        <Text style={[styles.balText, isOverdue ? { color: theme.live } : null]}>
                          {formatMoney(inst.balance, fees.summary?.currency)} remaining
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          <MobileSectionHeader title="Receipts" count={fees.payments.length} />
          {fees.payments.length === 0 ? (
            <MobileEmptyCard
              icon="receipt-outline"
              heading="No receipts yet"
              body="Recorded fee payments appear here automatically."
            />
          ) : (
            <View style={styles.cardList}>
              {fees.payments.map((p, idx) => (
                <TouchableOpacity
                  key={p.id}
                  activeOpacity={0.72}
                  onPress={() => setActivePayment(p)}
                  style={[styles.receiptRow, idx > 0 ? styles.rowDivider : null]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.title}>{p.receipt_number || "Fee receipt"}</Text>
                    <Text style={styles.meta}>
                      {formatFullDate(p.payment_date)} · {formatFriendlyStatus(p.payment_method)}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 2 }}>
                    <Text style={styles.amt}>{formatMoney(p.amount, p.currency)}</Text>
                    <Text style={styles.tapHint}>Details →</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </>
      ) : (
        <MobileEmptyCard
          icon="wallet-outline"
          heading="No fee records yet"
          body="Your child's fee plan and payment receipts will appear here."
        />
      )}

      {/* Interactive Receipt Detail Sheet */}
      <MobileDetailSheet
        visible={Boolean(activePayment)}
        title={activePayment?.receipt_number || "Payment Receipt"}
        subtitle={activePayment ? formatFullDate(activePayment.payment_date) : undefined}
        onClose={() => setActivePayment(null)}
      >
        {activePayment ? (
          <>
            <View style={styles.sheetAmountBox}>
              <Text style={styles.sheetAmountLabel}>Amount received</Text>
              <Text style={styles.sheetAmountVal}>
                {formatMoney(activePayment.amount, activePayment.currency)}
              </Text>
            </View>
            <View style={styles.detailRows}>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Student</Text>
                <Text style={styles.detailVal}>
                  {cleanDisplayName(selectedWard?.student_name, "Student")}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Payment method</Text>
                <Text style={styles.detailVal}>{formatFriendlyStatus(activePayment.payment_method)}</Text>
              </View>
              {activePayment.reference_number ? (
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Reference</Text>
                  <Text style={styles.detailVal}>{activePayment.reference_number}</Text>
                </View>
              ) : null}
              <View style={styles.detailRow}>
                <Text style={styles.detailKey}>Status</Text>
                <Text style={styles.detailVal}>{formatFriendlyStatus(activePayment.status)}</Text>
              </View>
            </View>
            <Text style={styles.auditNote}>
              Manually recorded by institute accounts (not online gateway verified).
            </Text>
          </>
        ) : null}
      </MobileDetailSheet>
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBtnText: { fontSize: 13.5, fontWeight: "700", color: theme.primary },
  chipRow: { gap: 8 },
  chip: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  chipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontSize: 13.5, fontWeight: "600", color: theme.inkSecondary },
  chipTextActive: { color: "#FFFFFF" },
  balanceCard: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 18,
    gap: 6,
    borderWidth: 1,
    borderColor: theme.border,
  },
  balanceLabel: { fontSize: 13, color: theme.inkSecondary },
  balanceBig: { fontSize: 30, fontWeight: "800", letterSpacing: -0.6 },
  balanceFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: theme.borderLight,
    paddingTop: 10,
    marginTop: 6,
  },
  balanceSub: { fontSize: 13, color: theme.inkSecondary },
  cardList: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  row: { padding: 16, gap: 5 },
  receiptRow: { flexDirection: "row", alignItems: "center", padding: 16, gap: 12 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 15, fontWeight: "700", color: theme.ink, flexShrink: 1 },
  meta: { fontSize: 13, color: theme.inkSecondary, lineHeight: 18 },
  balText: { fontSize: 13, fontWeight: "700", color: theme.warning, marginTop: 2 },
  amt: { fontSize: 16, fontWeight: "800", color: theme.success },
  tapHint: { fontSize: 12, fontWeight: "600", color: theme.primary },
  sheetAmountBox: {
    backgroundColor: theme.successSoft,
    borderRadius: 16,
    padding: 18,
    alignItems: "center",
    gap: 4,
  },
  sheetAmountLabel: { fontSize: 13, color: theme.success, fontWeight: "600" },
  sheetAmountVal: { fontSize: 30, fontWeight: "800", color: theme.success, letterSpacing: -0.5 },
  detailRows: { gap: 10 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailKey: { fontSize: 13.5, color: theme.inkMuted },
  detailVal: { fontSize: 14, fontWeight: "600", color: theme.ink },
  auditNote: { fontSize: 12, color: theme.inkMuted, lineHeight: 17 },
});
