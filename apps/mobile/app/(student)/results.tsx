import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function StudentResultsScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Results"
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate G — Assessments & Results"
        heading="No published exam results yet"
        body="Timed quizzes, submission receipts, and published marks will appear here in Gate G."
      />
    </MobileScreenShell>
  );
}
