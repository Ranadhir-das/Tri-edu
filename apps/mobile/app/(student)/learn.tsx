import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function StudentLearnScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Learn"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate G — LMS & Offline Notes"
        heading="Study library & offline downloads"
        body="Authorized notes, private downloads, and homework submissions activate in Gate G."
      />
    </MobileScreenShell>
  );
}
