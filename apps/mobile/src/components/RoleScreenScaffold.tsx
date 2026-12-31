import React from "react";
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { IS_PARENT_APP } from "../config/appVariant";
import { cleanDisplayName } from "../utils/formatters";

const primaryColor = IS_PARENT_APP ? "#0F6B61" : "#1B439B";
const primaryDark = IS_PARENT_APP ? "#0B534B" : "#15357A";
const primarySoft = IS_PARENT_APP ? "#EAF7F4" : "#EEF3FF";
const primaryBorder = IS_PARENT_APP ? "#B7E4DA" : "#C7D7FE";

export const theme = {
  bg: "#F6F6F4",
  surface: "#FFFFFF",
  surfaceMuted: "#EFEFED",
  primary: primaryColor,
  primaryDark,
  primarySoft,
  primaryBorder,
  ink: "#14171A",
  inkSecondary: "#525866",
  inkMuted: "#868C98",
  border: "#EAEAE5",
  borderLight: "#F2F2EE",
  live: "#DC2626",
  liveSoft: "#FEF2F2",
  liveBorder: "#FECACA",
  success: "#15803D",
  successSoft: "#F0FDF4",
  successBorder: "#BBF7D0",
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
  const displaySub = subtitle
    ? cleanDisplayName(subtitle, subtitle)
    : `${cleanDisplayName(instituteName, "Tri - Edu")} · ${roleLabel}`;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Calm, open native mobile top bar — no repetitive logo chrome */}
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {displaySub}
          </Text>
        </View>
        {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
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
        {typeof count === "number" && count > 0 ? (
          <Text style={styles.sectionCount}>{count}</Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={10} style={styles.sectionActionBtn}>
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
      <Text style={[styles.pillText, { color: map.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function MobileEmptyCard({
  heading,
  body,
  icon = "folder-open-outline",
}: {
  heading: string;
  body: string;
  gateLabel?: string;
  icon?: IoniconName;
}) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyIconBox}>
        <Ionicons name={icon} size={22} color={theme.inkMuted} />
      </View>
      <Text style={styles.emptyTitle}>{heading}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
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
      activeOpacity={0.78}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.btn,
        compact ? styles.btnCompact : null,
        bgStyle,
        disabled ? styles.btnDisabled : null,
      ]}
    >
      {icon ? <Ionicons name={icon} size={compact ? 15 : 17} color={fgColor} /> : null}
      <Text style={[styles.btnText, compact ? styles.btnTextCompact : null, { color: fgColor }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function MobileDetailSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <TouchableOpacity style={styles.sheetBackdropTap} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{title}</Text>
              {subtitle ? <Text style={styles.sheetSubtitle}>{subtitle}</Text> : null}
            </View>
            <TouchableOpacity
              accessibilityLabel="Close"
              onPress={onClose}
              style={styles.sheetCloseBtn}
            >
              <Ionicons name="close" size={20} color={theme.inkSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView
            style={{ maxHeight: 480 }}
            contentContainerStyle={{ gap: 14, paddingBottom: 6 }}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    backgroundColor: theme.bg,
  },
  headerTextWrap: { flex: 1 },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: theme.ink,
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 13,
    color: theme.inkSecondary,
    marginTop: 2,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 34,
    gap: 18,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: -6,
  },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: 7 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.ink,
    letterSpacing: -0.2,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.inkMuted,
  },
  sectionActionBtn: { flexDirection: "row", alignItems: "center", gap: 2 },
  sectionAction: { fontSize: 13, fontWeight: "600", color: theme.primary },

  pill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { fontSize: 11.5, fontWeight: "600" },

  emptyWrap: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: theme.border,
  },
  emptyIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 15.5, fontWeight: "700", color: theme.ink, textAlign: "center" },
  emptyBody: {
    fontSize: 13.5,
    color: theme.inkSecondary,
    textAlign: "center",
    lineHeight: 19,
  },

  btn: {
    height: 48,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  btnCompact: {
    height: 40,
    borderRadius: 11,
    paddingHorizontal: 14,
    gap: 6,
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
  btnText: { fontSize: 14.5, fontWeight: "700" },
  btnTextCompact: { fontSize: 13 },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(20, 23, 26, 0.45)",
    justifyContent: "flex-end",
  },
  sheetBackdropTap: { flex: 1 },
  sheetCard: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 10,
    gap: 14,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D6D8DC",
    alignSelf: "center",
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  sheetTitle: { fontSize: 19, fontWeight: "800", color: theme.ink, letterSpacing: -0.3 },
  sheetSubtitle: { fontSize: 13, color: theme.inkSecondary, marginTop: 2 },
  sheetCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: theme.surfaceMuted,
    alignItems: "center",
    justifyContent: "center",
  },
});
