import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { IoniconName, theme } from "../../src/components/RoleScreenScaffold";
import { GuardianWardProvider, useGuardianWards } from "../../src/auth/GuardianWardContext";

function SolidNavIcon({
  name,
  focused,
  badgeCount = 0,
}: {
  name: IoniconName;
  focused: boolean;
  badgeCount?: number;
}) {
  return (
    <View style={styles.iconWrap}>
      {focused ? <View style={styles.activeBar} /> : null}
      <Ionicons name={name} size={21} color={focused ? theme.primary : "#8C95A6"} />
      {badgeCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeCount > 9 ? "9+" : badgeCount}</Text>
        </View>
      ) : null}
    </View>
  );
}

function GuardianTabsInner() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 6);
  const { unreadNoticeCount } = useGuardianWards();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: "#6B7280",
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: "600", marginTop: 1 },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 56 + bottomPad,
          paddingTop: 7,
          paddingBottom: bottomPad,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: "Attendance",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="calendar" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: "Exams",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="school" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="notices"
        options={{
          title: "Notices",
          tabBarIcon: ({ focused }) => (
            <SolidNavIcon name="notifications" focused={focused} badgeCount={unreadNoticeCount} />
          ),
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: "Fees",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="wallet" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

export default function GuardianTabsLayout() {
  return (
    <GuardianWardProvider>
      <GuardianTabsInner />
    </GuardianWardProvider>
  );
}

const styles = StyleSheet.create({
  iconWrap: { alignItems: "center", justifyContent: "center", width: 44, height: 28 },
  activeBar: {
    position: "absolute",
    top: -8,
    width: 24,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: theme.primary,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: 5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: theme.live,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: theme.surface,
  },
  badgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
});
