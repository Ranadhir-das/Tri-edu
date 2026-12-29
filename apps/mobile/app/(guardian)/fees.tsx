import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileFeeLedgerPayload } from "../../src/api/client";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function GuardianFeesScreen() {
  const { me, client } = useMobileAuth();
  const [wards, setWards] = useState<Array<{ id: string; student_membership_id: string; student_name: string }>>([]);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);

  useEffect(() => {
    if (!client) return;
    void client
      .getVerifiedWards()
      .then((rows) => {
        setWards(rows);
        if (rows[0]) {
          void client.getWardFees(rows[0].student_membership_id).then(setFees).catch(() => setFees(null));
        }
      })
      .catch(() => setWards([]));
  }, [client]);

  return (
    <MobileScreenShell
      title="Fees & Receipts"
      subtitle="Read-only verified child fee ledger (manual offline payments)"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {wards.length > 1 ? (
        <View style={{ gap: 6 }}>
          {wards.map((w) => (
            <MobileActionButton
              key={w.id}
              label={`Fees for ${w.student_name}`}
              onPress={() => {
                if (!client) return;
                void client.getWardFees(w.student_membership_id).then(setFees);
              }}
            />
          ))}
        </View>
      ) : null}

      {fees?.summary ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.textPrimary }}>
            Outstanding: {fees.summary.currency} {fees.summary.outstanding_balance}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            Paid {fees.summary.currency} {fees.summary.total_paid} / Net Payable {fees.summary.currency}{" "}
            {fees.summary.total_payable}
          </Text>
          {fees.payments.map((p) => (
            <Text key={p.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • Receipt {p.receipt_number || "—"}: {p.currency} {p.amount} ({p.payment_date} · {p.status})
            </Text>
          ))}
        </View>
      ) : (
        <MobileEmptyCard
          gateLabel="Child Fee Ledger"
          heading="No fee agreements found"
          body="Fee agreements and manually recorded receipts for your verified child will appear here."
        />
      )}
    </MobileScreenShell>
  );
}
