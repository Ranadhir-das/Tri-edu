import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function StudentClassesScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Classes"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate F / H"
        heading="Enrolled classes & live rooms"
        body="Batch schedule and authorized LiveKit live classrooms activate in Gates F and H."
      />
    </MobileScreenShell>
  );
}
