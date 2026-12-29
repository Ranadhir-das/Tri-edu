import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function GuardianProgressScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Progress"
      roleLabel="Guardian"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate G"
        heading="Published marks & homework status"
        body="Guardians see published results and completion status for verified wards only (never unpublished answers or peer work)."
      />
    </MobileScreenShell>
  );
}
