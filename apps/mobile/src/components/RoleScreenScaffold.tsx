import React from "react";
import {
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export const theme = {
  canvas: "#F6F5F0",
  linen: "#EFECE4",
  surface: "#FFFFFF",
  surfaceSubtle: "#FAF9F5",
  pine: "#1B4332",
  pineDeep: "#143326",
  pineSoft: "#EEF5F1",
  pineBorder: "#C6DFD1",
  terracotta: "#B85D19",
  terracottaSoft: "#FEF5EC",
  terracottaBorder: "#F3D3B5",
  ink: "#171918",
  inkSecondary: "#57534E",
  inkMuted: "#78716C",
  border: "#E6E2D8",
  borderStrong: "#DDD8CC",
  danger: "#991B1B",
  dangerSoft: "#FEF2F2",
  dangerBorder: "#FECACA",
  success: "#166534",
  successSoft: "#F0FDF4",
  successBorder: "#BBF7D0",
};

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
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <View style={styles.brandGroup}>
          <View style={styles.crest}>
            <Text style={styles.crestText}>TE</Text>
          </View>
          <View style={styles.brandMeta}>
            <Text style={styles.brandKicker}>TRI - EDU</Text>
            <Text style={styles.instituteText} numberOfLines={1}>
              {instituteName}
            </Text>
          </View>
        </View>
        <View style={styles.topRight}>
          {headerRight}
          <View style={styles.rolePill}>
            <Text style={styles.rolePillText}>{roleLabel}</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.pine}
              colors={[theme.pine]}
            />
          ) : undefined
        }
      >
        <View style={styles.headingBlock}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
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
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {typeof count === "number" ? (
          <View style={styles.countChip}>
            <Text style={styles.countChipText}>{count}</Text>
          </View>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{actionLabel}</Text>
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
  tone?: "pine" | "terracotta" | "danger" | "neutral";
}) {
  const palette =
    tone === "pine"
      ? { bg: theme.pineSoft, border: theme.pineBorder, text: theme.pine }
      : tone === "terracotta"
        ? { bg: theme.terracottaSoft, border: theme.terracottaBorder, text: theme.terracotta }
        : tone === "danger"
          ? { bg: theme.dangerSoft, border: theme.dangerBorder, text: theme.danger }
          : { bg: theme.linen, border: theme.border, text: theme.inkSecondary };

  return (
    <View style={[styles.statusPill, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.statusPillText, { color: palette.text }]}>{label}</Text>
    </View>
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
  variant,
  disabled = false,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  variant?: "primary" | "secondary" | "terracotta" | "danger";
  disabled?: boolean;
  compact?: boolean;
}) {
  const resolved = variant ?? (danger ? "danger" : "primary");
  const containerStyle =
    resolved === "danger"
      ? styles.buttonDanger
      : resolved === "terracotta"
        ? styles.buttonTerracotta
        : resolved === "secondary"
          ? styles.buttonSecondary
          : styles.buttonPrimary;
  const textStyle =
    resolved === "secondary" ? styles.buttonSecondaryText : styles.buttonText;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.82}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        compact ? styles.buttonCompact : null,
        containerStyle,
        disabled ? styles.buttonDisabled : null,
      ]}
    >
      <Text style={[textStyle, compact ? styles.buttonTextCompact : null]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.canvas,
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.linen,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, marginRight: 8 },
  crest: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: theme.pine,
    alignItems: "center",
    justifyContent: "center",
  },
  crestText: { color: theme.canvas, fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  brandMeta: { flex: 1 },
  brandKicker: {
    fontSize: 9,
    fontWeight: "700",
    color: theme.pine,
    letterSpacing: 1.4,
  },
  instituteText: { color: theme.ink, fontSize: 14, fontWeight: "700", marginTop: 1 },
  topRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  rolePill: {
    backgroundColor: theme.pineSoft,
    borderWidth: 1,
    borderColor: theme.pineBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolePillText: { color: theme.pine, fontSize: 11, fontWeight: "700" },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  headingBlock: { gap: 3, marginBottom: 2 },
  title: { fontSize: 22, fontWeight: "700", color: theme.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 19 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  countChip: {
    backgroundColor: theme.linen,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  countChipText: { fontSize: 11, fontWeight: "700", color: theme.inkSecondary },
  sectionAction: { fontSize: 12.5, fontWeight: "700", color: theme.pine },
  statusPill: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusPillText: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.3 },
  card: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    elevation: 1,
  },
  gatePill: {
    alignSelf: "flex-start",
    backgroundColor: theme.linen,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  gateText: { fontSize: 10.5, fontWeight: "700", color: theme.inkSecondary, letterSpacing: 0.4 },
  cardTitle: { fontSize: 15, fontWeight: "700", color: theme.ink },
  cardBody: { fontSize: 13.5, color: theme.inkSecondary, lineHeight: 20 },
  button: {
    minHeight: 46,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  buttonCompact: {
    minHeight: 38,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 9,
  },
  buttonPrimary: { backgroundColor: theme.pine },
  buttonTerracotta: { backgroundColor: theme.terracotta },
  buttonSecondary: {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.borderStrong,
  },
  buttonDanger: { backgroundColor: theme.danger },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  buttonSecondaryText: { color: theme.ink, fontSize: 13.5, fontWeight: "600" },
  buttonTextCompact: { fontSize: 12.5 },
});
