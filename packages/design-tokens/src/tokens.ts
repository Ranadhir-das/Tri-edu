/**
 * Shared design tokens for Tri - Edu Web & Mobile.
 * Aesthetic: Warm editorial paper stone (#F6F5F0), pure white working surfaces,
 * deep scholarly pine (#1B4332) primary brand, warm terracotta (#B85D19) secondary accent,
 * charcoal ink (#171918) typography — WCAG 2.2 AA/AAA contrast verified.
 */
export const colors = {
  ink950: "#171918",
  navy900: "#1B4332",
  navy800: "#244F3C",
  navy700: "#3D4440",
  canvas: "#F6F5F0",
  sidebarBg: "#EFECE4",
  surface: "#FFFFFF",
  surfaceSubtle: "#F4F2EC",
  borderDefault: "#DDD8CC",
  borderSubtle: "#E6E2D8",
  textPrimary: "#171918",
  textSecondary: "#57534E",
  textMuted: "#78716C",
  teal700: "#1B4332",
  teal800: "#143326",
  teal600: "#245A44",
  teal50: "#EEF5F1",
  tealBorder: "#C5DDD0",
  accentWarm: "#B85D19",
  accentWarmBg: "#FDF4EC",
  accentWarmBorder: "#F3D3B8",
  focusRing: "#1B4332",
  status: {
    successText: "#1B4332",
    successBg: "#EEF5F1",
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
    neutralBorder: "#DDD8CC",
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
