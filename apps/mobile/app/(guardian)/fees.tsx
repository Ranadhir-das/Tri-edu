import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function GuardianFeesScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Fees"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate F — Manual Fee Ledger"
        heading="Read-only fee ledger & receipts"
        body="Installment schedules, recorded offline receipts, and dues summaries activate in Gate F."
      />
    </MobileScreenShell>
  );
}
