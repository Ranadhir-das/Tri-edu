import React from "react";
import { Text, View } from "react-native";
import { Tabs } from "expo-router";
import { theme } from "../../src/components/RoleScreenScaffold";

function TabGlyph({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <View
      style={{
        width: 34,
        height: 26,
        borderRadius: 13,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: focused ? theme.pineSoft : "transparent",
      }}
    >
      <Text style={{ fontSize: 14, color: focused ? theme.pine : theme.inkMuted, fontWeight: "700" }}>
        {glyph}
      </Text>
    </View>
  );
}

export default function StudentTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.pine,
        tabBarInactiveTintColor: theme.inkMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginBottom: 4,
        },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          height: 62,
          paddingTop: 5,
        },
      }}
    >
      <Tabs.Screen
        name="today"
        options={{
          title: "Today",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="☀" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="classes"
        options={{
          title: "Live & Courses",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="▶" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: "Study",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="◈" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: "Results",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="★" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => <TabGlyph glyph="●" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
