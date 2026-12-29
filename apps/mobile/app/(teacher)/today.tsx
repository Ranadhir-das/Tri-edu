import React from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "@edtech/design-tokens";
import { useMobileAuth } from "../../src/auth/AuthContext";
import {
  MobileActionButton,
  MobileEmptyCard,
  MobileScreenShell,
} from "../../src/components/RoleScreenScaffold";

export default function TeacherTodayScreen() {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Today"
      subtitle={`Signed in as ${me?.user.full_name || "Teacher"}`}
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard
        gateLabel="Gate F — Academic Schedule"
        heading="No sessions scheduled today"
        body="Daily timetable, staff check-in, and physical/online class attendance registers activate in Gate F. Zero placeholder classes are displayed."
      />
    </MobileScreenShell>
  );
}

export function TeacherPlaceholderTab({
  title,
  gateLabel,
  heading,
  body,
}: {
  title: string;
  gateLabel: string;
  heading: string;
  body: string;
}) {
  const { me } = useMobileAuth();
  return (
    <MobileScreenShell
      title={title}
      roleLabel="Teacher"
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <MobileEmptyCard gateLabel={gateLabel} heading={heading} body={body} />
    </MobileScreenShell>
  );
}

export function MobileMorePanel({ roleLabel }: { roleLabel: string }) {
  const router = useRouter();
  const { me, signOut } = useMobileAuth();
  return (
    <MobileScreenShell
      title="Profile & Settings"
      roleLabel={roleLabel}
      instituteName={me?.active_membership?.institute_name || "Institute"}
    >
      <View
        style={{
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.borderDefault,
          borderRadius: 8,
          padding: 16,
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 16, fontWeight: "600", color: colors.textPrimary }}>
          {me?.user.full_name}
        </Text>
        <Text style={{ fontSize: 13, color: colors.textSecondary }}>{me?.user.email}</Text>
        <Text style={{ fontSize: 13, color: colors.textSecondary }}>
          Active Role: {me?.active_membership?.role_name}
        </Text>
      </View>
      <MobileActionButton
        label="Switch Institute / Role"
        onPress={() => router.push("/(auth)/select-membership")}
      />
      <MobileActionButton
        label="Sign Out"
        danger
        onPress={async () => {
          await signOut();
          router.replace("/(auth)/login");
        }}
      />
    </MobileScreenShell>
  );
}
