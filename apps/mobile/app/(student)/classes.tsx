import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileAttendanceHistory, MobileFeeLedgerPayload } from "../../src/api/client";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function StudentClassesScreen() {
  const { me, client } = useMobileAuth();
  const [att, setAtt] = useState<MobileAttendanceHistory | null>(null);
  const [fees, setFees] = useState<MobileFeeLedgerPayload | null>(null);

  useEffect(() => {
    if (!client) return;
    void Promise.all([
      client.getMyAttendance().catch(() => null),
      client.getMyFees().catch(() => null),
    ]).then(([a, f]) => {
      setAtt(a);
      setFees(f);
    });
  }, [client]);

  return (
    <MobileScreenShell
      title="Attendance & Fees"
      subtitle="Your verified classroom attendance history & fee receipts"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      {fees?.summary ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderDefault,
            borderRadius: 8,
            padding: 14,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            My Fee Balance (Manual Ledger)
          </Text>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.textPrimary }}>
            Outstanding: {fees.summary.currency} {fees.summary.outstanding_balance}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>
            Paid {fees.summary.currency} {fees.summary.total_paid} / Payable {fees.summary.currency}{" "}
            {fees.summary.total_payable}
          </Text>
          {fees.payments.slice(0, 3).map((p) => (
            <Text key={p.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • Receipt {p.receipt_number || "—"}: {p.currency} {p.amount} ({p.payment_date} · {p.status})
            </Text>
          ))}
        </View>
      ) : null}

      {att && att.records.length > 0 ? (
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
          <Text style={{ fontSize: 13, fontWeight: "600", color: colors.textSecondary }}>
            Recent Attendance Log
          </Text>
          {att.records.slice(0, 8).map((r) => (
            <Text key={r.id} style={{ fontSize: 12, color: colors.textPrimary }}>
              • {new Date(r.session_start_at).toLocaleDateString()} · {r.subject_name} — {r.status}
            </Text>
          ))}
        </View>
      ) : (
        <MobileEmptyCard
          gateLabel="Student Classes"
          heading="No attendance records yet"
          body="Finalized class attendance logs appear here. Live interactive video classrooms activate in Gate H."
        />
      )}
    </MobileScreenShell>
  );
}
