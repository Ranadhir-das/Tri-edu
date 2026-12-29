import React from "react";
import { useMobileAuth } from "../../src/auth/AuthContext";
import { MobileEmptyCard, MobileScreenShell } from "../../src/components/RoleScreenScaffold";

export default function StudentTodayScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Today"
      subtitle={`Welcome, ${me?.user.full_name || "Student"}`}
      roleLabel="Student"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate F — Student Timetable"
        heading="No upcoming classes yet"
        body="Your next class, daily timetable, QR check-in, and LiveKit join actions will appear here in Gates F and H."
      />
    </MobileScreenShell>
  );
}
