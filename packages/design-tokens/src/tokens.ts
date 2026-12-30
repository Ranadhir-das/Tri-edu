/**
 * Shared design tokens for Tri - Edu Web & Mobile.
 * Aesthetic: Warm editorial paper stone (#F7F8FA), pure white working surfaces,
 * deep scholarly pine (#1D4ED8) primary brand, warm terracotta (#D97706) secondary accent,
 * charcoal ink (#111827) typography — WCAG 2.2 AA/AAA contrast verified.
 */
export const colors = {
  ink950: "#111827",
  navy900: "#1D4ED8",
  navy800: "#244F3C",
  navy700: "#3D4440",
  canvas: "#F7F8FA",
  sidebarBg: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceSubtle: "#F3F4F6",
  borderDefault: "#D1D5DB",
  borderSubtle: "#E5E7EB",
  textPrimary: "#111827",
  textSecondary: "#4B5563",
  textMuted: "#6B7280",
  teal700: "#1D4ED8",
  teal800: "#1E40AF",
  teal600: "#2563EB",
  teal50: "#EFF6FF",
  tealBorder: "#C5DDD0",
  accentWarm: "#D97706",
  accentWarmBg: "#FDF4EC",
  accentWarmBorder: "#F3D3B8",
  focusRing: "#1D4ED8",
  status: {
    successText: "#1D4ED8",
    successBg: "#EFF6FF",
    successBorder: "#C5DDD0",
    warningText: "#9A4D10",
    warningBg: "#FDF6ED",
    warningBorder: "#F3D6B5",
    dangerText: "#9B2226",
    dangerBg: "#FDF2F2",
    dangerBorder: "#F5C6C7",
    infoText: "#1E3A5F",
    infoBg: "#EFF4FA",
    infoBorder: "#C5D7EC",
    neutralText: "#44403C",
    neutralBg: "#F3F1EA",
    neutralBorder: "#D1D5DB",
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
  sm: 8,
  md: 12,
  lg: 16,
} as const;

export const typography = {
  fontSans: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  fontDisplay: "'Newsreader', Georgia, 'Times New Roman', serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  sizes: {
    pageTitle: 24,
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
