import React from "react";
import { View } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { IoniconName, theme } from "../../src/components/RoleScreenScaffold";

function SolidNavIcon({ name, focused }: { name: IoniconName; focused: boolean }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center", width: 44, height: 28 }}>
      {focused ? (
        <View
          style={{
            position: "absolute",
            top: -8,
            width: 24,
            height: 2.5,
            borderRadius: 2,
            backgroundColor: theme.primary,
          }}
        />
      ) : null}
      <Ionicons
        name={name}
        size={21}
        color={focused ? theme.primary : "#8C95A6"}
      />
    </View>
  );
}

export default function StudentTabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 6);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: "#6B7280",
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: "600",
          marginTop: 1,
        },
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
        name="today"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="classes"
        options={{
          title: "Classes",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="videocam" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: "Study",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="book" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: "Results",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="stats-chart" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => <SolidNavIcon name="person" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
