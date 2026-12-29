/**
 * Shared design tokens for edtech-platform Web & Mobile.
 * Aesthetic: Deep ink/navy primary, clean off-white canvas, white working surfaces,
 * restrained teal accent, WCAG 2.2 AA contrast verified.
 */
export const colors = {
  ink950: "#0B1324",
  navy900: "#0F172A",
  navy800: "#1E293B",
  navy700: "#334155",
  canvas: "#F7F8FA",
  surface: "#FFFFFF",
  surfaceSubtle: "#F1F5F9",
  borderDefault: "#CBD5E1",
  borderSubtle: "#E2E8F0",
  textPrimary: "#0B1324",
  textSecondary: "#475569",
  textMuted: "#64748B",
  teal700: "#0F766E",
  teal800: "#115E59",
  teal600: "#0D9488",
  teal50: "#F0FDFA",
  tealBorder: "#99F6E4",
  focusRing: "#0D9488",
  status: {
    successText: "#166534",
    successBg: "#F0FDF4",
    successBorder: "#BBF7D0",
    warningText: "#92400E",
    warningBg: "#FFFBEB",
    warningBorder: "#FDE68A",
    dangerText: "#991B1B",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",
    infoText: "#1E3A8A",
    infoBg: "#EFF6FF",
    infoBorder: "#BFDBFE",
    neutralText: "#334155",
    neutralBg: "#F1F5F9",
    neutralBorder: "#CBD5E1",
  },
} as const;

export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  lg: 10,
} as const;

export const typography = {
  fontSans: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  sizes: {
    pageTitle: 22,
    sectionTitle: 16,
    cardTitle: 14,
    bodyWeb: 14,
    bodyMobile: 15,
    caption: 12,
  },
} as const;

export const tokens = {
  colors,
  spacing,
  radii,
  typography,
} as const;

export type DesignTokens = typeof tokens;
