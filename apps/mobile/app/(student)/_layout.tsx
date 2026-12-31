import React from "react";
import { StyleSheet, View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { IoniconName, theme } from "../../src/components/RoleScreenScaffold";

function TabIcon({
  activeName,
  inactiveName,
  focused,
}: {
  activeName: IoniconName;
  inactiveName: IoniconName;
  focused: boolean;
}) {
  return (
    <View style={[styles.pillWrap, focused ? styles.pillWrapActive : null]}>
      <Ionicons
        name={focused ? activeName : inactiveName}
        size={21}
        color={focused ? theme.primary : "#7C8391"}
      />
    </View>
  );
}

export default function StudentTabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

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
        name="today"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="home" inactiveName="home-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="classes"
        options={{
          title: "Classes",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="videocam" inactiveName="videocam-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: "Study",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="book" inactiveName="book-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: "Results",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="ribbon" inactiveName="ribbon-outline" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => (
            <TabIcon activeName="person" inactiveName="person-outline" focused={focused} />
          ),
        }}
      />
    </Tabs>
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
});
