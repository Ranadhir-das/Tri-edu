import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { IoniconName, theme } from "../../src/components/RoleScreenScaffold";
import { GuardianWardProvider, useGuardianWards } from "../../src/auth/GuardianWardContext";

function TabIcon({
  activeName,
  inactiveName,
  focused,
  badgeCount = 0,
}: {
  activeName: IoniconName;
  inactiveName: IoniconName;
  focused: boolean;
  badgeCount?: number;
}) {
  return (
    <View style={[styles.pillWrap, focused ? styles.pillWrapActive : null]}>
      <Ionicons
        name={focused ? activeName : inactiveName}
        size={21}
        color={focused ? theme.primary : "#7C8391"}
      />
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
  const bottomPad = Math.max(insets.bottom, 8);
  const { unreadNoticeCount } = useGuardianWards();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: "#7C8391",
        tabBarLabelStyle: {
          fontSize: 11.5,
          fontWeight: "600",
          marginTop: 2,
        },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 62 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="home" inactiveName="home-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: "Attendance",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="calendar" inactiveName="calendar-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: "Exams",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="school" inactiveName="school-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="notices"
        options={{
          title: "Notices",
          tabBarIcon: ({ focused }) => (
            <TabIcon
              activeName="notifications"
              inactiveName="notifications-outline"
              focused={focused}
              badgeCount={unreadNoticeCount}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: "Fees",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="wallet" inactiveName="wallet-outline" focused={focused} />
          ),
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
  pillWrap: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pillWrapActive: {
    backgroundColor: theme.primarySoft,
  },
  badge: {
    position: "absolute",
    top: -1,
    right: 6,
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
