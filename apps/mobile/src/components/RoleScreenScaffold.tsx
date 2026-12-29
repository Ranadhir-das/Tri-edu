import React from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, radii, spacing } from "@edtech/design-tokens";

export function MobileScreenShell({
  title,
  subtitle,
  roleLabel,
  instituteName,
  children,
}: {
  title: string;
  subtitle?: string;
  roleLabel: string;
  instituteName: string;
  children: React.ReactNode;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Text style={styles.instituteText} numberOfLines={1}>
          {instituteName}
        </Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{roleLabel}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function MobileEmptyCard({
  heading,
  body,
  gateLabel,
}: {
  heading: string;
  body: string;
  gateLabel: string;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.gatePill}>
        <Text style={styles.gateText}>{gateLabel}</Text>
      </View>
      <Text style={styles.cardTitle}>{heading}</Text>
      <Text style={styles.cardBody}>{body}</Text>
    </View>
  );
}

export function MobileActionButton({
  label,
  onPress,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.button, danger ? styles.buttonDanger : styles.buttonPrimary]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.navy900,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  instituteText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600", flex: 1, marginRight: spacing[2] },
  badge: { backgroundColor: colors.teal700, paddingHorizontal: spacing[2], paddingVertical: 4, borderRadius: radii.sm },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },
  content: { padding: spacing[4], gap: spacing[4] },
  title: { fontSize: 20, fontWeight: "600", color: colors.textPrimary },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginTop: -8 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    borderRadius: radii.md,
    padding: spacing[4],
    gap: spacing[2],
  },
  gatePill: {
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.sm,
    paddingHorizontal: spacing[2],
    paddingVertical: 2,
  },
  gateText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary },
  cardTitle: { fontSize: 15, fontWeight: "600", color: colors.textPrimary },
  cardBody: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  button: {
    minHeight: 48,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing[4],
  },
  buttonPrimary: { backgroundColor: colors.teal700 },
  buttonDanger: { backgroundColor: colors.status.dangerText },
  buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
});
