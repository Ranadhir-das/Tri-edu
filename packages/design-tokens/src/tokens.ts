/**
 * Shared design tokens for Tri - Edu Web & Mobile.
 * Aesthetic: Warm paper canvas (#F6F6F4), crisp white working surfaces (#FFFFFF),
 * Academic Navy (#1B439B) for Institute/Student, Forest Teal (#0F6B61) for Faculty/Parent,
 * and Obsidian ink (#14171A) typography — WCAG 2.2 AA/AAA contrast verified.
 */
export const colors = {
  ink950: "#14171A",
  navy900: "#1B439B",
  navy800: "#15357A",
  navy700: "#3D4450",
  canvas: "#F6F6F4",
  sidebarBg: "#FBFAF8",
  surface: "#FFFFFF",
  surfaceSubtle: "#F1F0EC",
  borderDefault: "#D8D7D1",
  borderSubtle: "#E6E5E0",
  textPrimary: "#14171A",
  textSecondary: "#525866",
  textMuted: "#717680",
  teal700: "#0F6B61",
  teal800: "#0B534B",
  teal600: "#148074",
  teal50: "#EAF7F4",
  tealBorder: "#B7E4DA",
  accentWarm: "#B45309",
  accentWarmBg: "#FFFBEB",
  accentWarmBorder: "#FDE68A",
  focusRing: "#1B439B",
  status: {
    successText: "#15803D",
    successBg: "#F0FDF4",
    successBorder: "#BBF7D0",
    warningText: "#B45309",
    warningBg: "#FFFBEB",
    warningBorder: "#FDE68A",
    dangerText: "#B91C1C",
    dangerBg: "#FEF2F2",
    dangerBorder: "#FECACA",
    infoText: "#1B439B",
    infoBg: "#EEF3FF",
    infoBorder: "#C7D7FE",
    neutralText: "#525866",
    neutralBg: "#F1F0EC",
    neutralBorder: "#E4E3DD",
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
  fontDisplay: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  sizes: {
    pageTitle: 24,
    sectionTitle: 16,
    cardTitle: 14.5,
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
