import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function GuardianAttendanceScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Attendance"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate F"
        heading="Linked child attendance history"
        body="Physical and online class attendance logs for verified linked children activate in Gate F."
      />
    </MobileScreenShell>
  );
}
