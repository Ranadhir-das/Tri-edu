import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { useGuardianWards } from "../../src/auth/GuardianWardContext";
import { MobileFeeLedgerPayload } from "../../src/api/client";
import {
  MobileEmptyCard,
  MobileScreenShell,
  MobileSectionHeader,
  MobileStatusPill,
  theme,
} from "../../src/components/RoleScreenScaffold";

function formatInr(val: string | undefined, currency = "INR"): string {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return `${currency} ${val || "0"}`;
  const sym = currency === "INR" ? "₹" : `${currency} `;
  return `${sym}${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function formatMethod(method: string): string {
  return method
    .replace(/^MANUAL_/, "")
    .replace(/_REF$/, "")
    .replace(/_/g, " ");
}

export default function GuardianFeesScreen() {
  const router = useRouter();
  const { me, client } = useMobileAuth();
  const { wards, selectedWardId, setSelectedWardId, refreshWardsAndInboxCount } = useGuardianWards();
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);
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

  return (
    <MobileScreenShell
      title="Fees & Receipts"
      subtitle="Student fee schedule, dues & payment receipts"
      roleLabel="Parent"
      instituteName={me?.active_membership?.institute_name || "Tri - Edu"}
      onRefresh={onRefresh}
      refreshing={refreshing}
      headerRight={
        <TouchableOpacity
          accessibilityLabel="Account and profile"
          onPress={() => router.push("/(guardian)/more")}
          style={styles.profileBtn}
        >
          <Ionicons name="person-circle" size={24} color={theme.inkSecondary} />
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
                  {w.student_name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {fees?.summary ? (
        <>
          <View style={styles.metricStrip}>
            <View style={styles.cell}>
              <Text style={styles.val}>{formatInr(fees.summary.total_payable, fees.summary.currency)}</Text>
              <Text style={styles.lbl}>Total Payable</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text style={[styles.val, { color: theme.success }]}>
                {formatInr(fees.summary.total_paid, fees.summary.currency)}
              </Text>
              <Text style={styles.lbl}>Paid</Text>
            </View>
            <View style={styles.div} />
            <View style={styles.cell}>
              <Text
                style={[
                  styles.val,
                  {
                    color:
                      Number(fees.summary.outstanding_balance) > 0 ? theme.warning : theme.success,
                  },
                ]}
              >
                {formatInr(fees.summary.outstanding_balance, fees.summary.currency)}
              </Text>
              <Text style={styles.lbl}>Balance Due</Text>
            </View>
          </View>

          {Number(fees.summary.total_concessions || 0) > 0 ? (
            <View style={styles.concessionBanner}>
              <Ionicons name="pricetag" size={14} color={theme.success} />
              <Text style={styles.concessionText}>
                Approved Concession Applied: {formatInr(fees.summary.total_concessions, fees.summary.currency)}
              </Text>
            </View>
          ) : null}

          {allInstallments.length > 0 ? (
            <>
              <MobileSectionHeader title="Installment Schedule" count={allInstallments.length} />
              <View style={styles.listGroup}>
                {allInstallments.map((inst, idx) => {
                  const bal = Number(inst.balance || 0);
                  const isOverdue = bal > 0 && inst.due_date < todayIso;
                  return (
                    <View key={inst.id} style={[styles.blockRow, idx > 0 ? styles.rowDivider : null]}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.title} numberOfLines={1}>
                          {inst.label}
                        </Text>
                        <MobileStatusPill
                          label={isOverdue ? "OVERDUE" : inst.status}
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
                        Due {inst.due_date} · Paid {formatInr(inst.amount_paid, fees.summary?.currency)} of{" "}
                        {formatInr(inst.amount_due, fees.summary?.currency)}
                      </Text>
                      {bal > 0 ? (
                        <Text style={[styles.balText, isOverdue ? { color: theme.live } : null]}>
                          Remaining: {formatInr(inst.balance, fees.summary?.currency)}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          {(fees.agreements || []).length > 0 ? (
            <>
              <MobileSectionHeader title="Fee Plan Breakdown" count={fees.agreements.length} />
              <View style={styles.listGroup}>
                {fees.agreements.map((agr, idx) => (
                  <View key={agr.id} style={[styles.blockRow, idx > 0 ? styles.rowDivider : null]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.title}>{agr.plan_name_snapshot}</Text>
                      <MobileStatusPill label={agr.agreement_number} tone="neutral" />
                    </View>
                    {(agr.components_snapshot || []).map((c, ci) => (
                      <View key={`${agr.id}-c-${ci}`} style={styles.compRow}>
                        <Text style={styles.meta}>{c.label}</Text>
                        <Text style={styles.compAmt}>{formatInr(c.amount, fees.summary?.currency)}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <MobileSectionHeader title="Payment Receipts" count={fees.payments.length} />
          {fees.payments.length === 0 ? (
            <MobileEmptyCard
              icon="receipt"
              gateLabel="Receipts"
              heading="No payments recorded yet"
              body="Official institute payment receipts appear here as soon as fees are recorded."
            />
          ) : (
            <View style={styles.listGroup}>
              {fees.payments.map((p, idx) => (
                <View key={p.id} style={[styles.blockRow, idx > 0 ? styles.rowDivider : null]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{p.receipt_number || "Receipt"}</Text>
                      <Text style={styles.meta}>
                        {p.payment_date} · {formatMethod(p.payment_method)}
                        {p.reference_number ? ` · Ref: ${p.reference_number}` : ""}
                      </Text>
                    </View>
                    <Text style={styles.amt}>{formatInr(p.amount, p.currency)}</Text>
                  </View>
                  <Text style={styles.auditNote}>
                    Manually recorded by institute accounts · Status: {p.status}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      ) : (
        <MobileEmptyCard
          icon="wallet"
          gateLabel="Fees"
          heading="No fee records"
          body="Fee agreements, installments, and receipts for your verified student appear here."
        />
      )}
    </MobileScreenShell>
  );
}

const styles = StyleSheet.create({
  profileBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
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
  val: { fontSize: 15.5, fontWeight: "800", color: theme.ink },
  lbl: { fontSize: 10.5, color: theme.inkMuted },
  div: { width: 1, height: 26, backgroundColor: theme.border },
  concessionBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: theme.successSoft,
    borderWidth: 1,
    borderColor: theme.successBorder,
    borderRadius: 10,
    padding: 10,
  },
  concessionText: { fontSize: 12, fontWeight: "600", color: theme.success },
  listGroup: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    overflow: "hidden",
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.borderLight },
  blockRow: { padding: 13, gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  compRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 2 },
  compAmt: { fontSize: 12, fontWeight: "600", color: theme.ink },
  title: { fontSize: 13.5, fontWeight: "700", color: theme.ink, flexShrink: 1 },
  meta: { fontSize: 11.5, color: theme.inkSecondary },
  balText: { fontSize: 12, fontWeight: "700", color: theme.warning },
  amt: { fontSize: 14.5, fontWeight: "800", color: theme.success },
  auditNote: { fontSize: 10.5, color: theme.inkMuted, marginTop: 2 },
});
