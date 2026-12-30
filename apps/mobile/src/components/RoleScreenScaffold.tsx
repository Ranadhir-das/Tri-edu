import React from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

export const theme = {
  bg: "#F7F8FA",
  surface: "#FFFFFF",
  surfaceMuted: "#F2F4F7",
  primary: "#1D4ED8",
  primaryDark: "#1E40AF",
  primarySoft: "#EFF6FF",
  primaryBorder: "#BFDBFE",
  ink: "#111827",
  inkSecondary: "#4B5563",
  inkMuted: "#6B7280",
  border: "#E5E7EB",
  borderLight: "#F0F2F5",
  live: "#DC2626",
  liveSoft: "#FEF2F2",
  liveBorder: "#FECACA",
  success: "#059669",
  successSoft: "#ECFDF5",
  successBorder: "#A7F3D0",
  warning: "#B45309",
  warningSoft: "#FFFBEB",
  warningBorder: "#FDE68A",
};

export type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

export function MobileScreenShell({
  title,
  subtitle,
  roleLabel,
  instituteName,
  onRefresh,
  refreshing = false,
  headerRight,
  children,
}: {
  title: string;
  subtitle?: string;
  roleLabel: string;
  instituteName: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Single, crisp 54px Native App Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.logoMark}>
            <Text style={styles.logoMarkText}>TE</Text>
          </View>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {subtitle || `${instituteName} · ${roleLabel}`}
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>{headerRight}</View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function MobileSectionHeader({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionLeft}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {typeof count === "number" ? <Text style={styles.sectionCount}>{count}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8} style={styles.sectionActionBtn}>
          <Text style={styles.sectionAction}>{actionLabel}</Text>
          <Ionicons name="chevron-forward" size={14} color={theme.primary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function MobileStatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "primary" | "live" | "success" | "warning" | "neutral";
}) {
  const map = {
    primary: { bg: theme.primarySoft, text: theme.primary },
    live: { bg: theme.liveSoft, text: theme.live },
    success: { bg: theme.successSoft, text: theme.success },
    warning: { bg: theme.warningSoft, text: theme.warning },
    neutral: { bg: theme.surfaceMuted, text: theme.inkSecondary },
  }[tone];

  return (
    <View style={[styles.pill, { backgroundColor: map.bg }]}>
      <Text style={[styles.pillText, { color: map.text }]}>{label}</Text>
    </View>
  );
}

export function MobileEmptyCard({
  heading,
  body,
  gateLabel,
  icon = "folder-open",
}: {
  heading: string;
  body: string;
  gateLabel: string;
  icon?: IoniconName;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIconBox}>
        <Ionicons name={icon} size={20} color={theme.inkMuted} />
      </View>
      <Text style={styles.emptyTitle}>{heading}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      <Text style={styles.emptyMeta}>{gateLabel}</Text>
    </View>
  );
}

export function MobileActionButton({
  label,
  onPress,
  danger = false,
  variant,
  icon,
  disabled = false,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  variant?: "primary" | "secondary" | "live" | "danger";
  icon?: IoniconName;
  disabled?: boolean;
  compact?: boolean;
}) {
  const resolved = variant ?? (danger ? "danger" : "primary");
  const bgStyle =
    resolved === "danger"
      ? styles.btnDanger
      : resolved === "live"
        ? styles.btnLive
        : resolved === "secondary"
          ? styles.btnSecondary
          : styles.btnPrimary;
  const fgColor = resolved === "secondary" ? theme.ink : "#FFFFFF";

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.8}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        compact ? styles.btnCompact : null,
        bgStyle,
        disabled ? styles.btnDisabled : null,
      ]}
    >
      {icon ? <Ionicons name={icon} size={compact ? 14 : 16} color={fgColor} /> : null}
      <Text style={[styles.btnText, compact ? styles.btnTextCompact : null, { color: fgColor }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  header: {
    height: 54,
    backgroundColor: theme.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: theme.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  logoMarkText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800", letterSpacing: 0.4 },
  headerTextWrap: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: "700", color: theme.ink, letterSpacing: -0.2 },
  headerSub: { fontSize: 11.5, color: theme.inkMuted, marginTop: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, gap: 14 },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: -4,
  },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
  sectionTitle: { fontSize: 14, fontWeight: "700", color: theme.ink, letterSpacing: -0.1 },
  sectionCount: {
    fontSize: 11.5,
    fontWeight: "600",
    color: theme.inkMuted,
    backgroundColor: theme.surfaceMuted,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 6,
  },
  sectionActionBtn: { flexDirection: "row", alignItems: "center", gap: 2 },
  sectionAction: { fontSize: 12.5, fontWeight: "600", color: theme.primary },

  pill: {
    alignSelf: "flex-start",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillText: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.2 },

  emptyWrap: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 6,
  },
  emptyIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  emptyTitle: { fontSize: 14.5, fontWeight: "700", color: theme.ink, textAlign: "center" },
  emptyBody: { fontSize: 12.5, color: theme.inkSecondary, textAlign: "center", lineHeight: 18 },
  emptyMeta: { fontSize: 11, color: theme.inkMuted, marginTop: 2 },

  btn: {
    height: 42,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 14,
  },
  btnCompact: {
    height: 36,
    borderRadius: 8,
    paddingHorizontal: 12,
    gap: 5,
  },
  btnPrimary: { backgroundColor: theme.primary },
  btnLive: { backgroundColor: theme.live },
  btnDanger: { backgroundColor: theme.live },
  btnSecondary: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { fontSize: 13.5, fontWeight: "600" },
  btnTextCompact: { fontSize: 12.5 },
});
