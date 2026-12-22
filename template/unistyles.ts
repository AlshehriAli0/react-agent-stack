import { StyleSheet } from "react-native-unistyles";

const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

const radius = { sm: 6, md: 10, lg: 16, xl: 24, pill: 999 } as const;

const curve = "continuous" as const;

const text = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: "700" },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "400" },
  label: { fontSize: 14, lineHeight: 18, fontWeight: "500" },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "400" },
} as const;

const shared = { space, radius, curve, text } as const;

const light = {
  ...shared,
  colors: {
    background: "#ffffff",
    surface: "#f4f4f5",
    surfaceRaised: "#ffffff",
    border: "#e4e4e7",
    text: "#09090b",
    textMuted: "#6b6b73",
    textInverted: "#ffffff",
    accent: "#2563eb",
    danger: "#dc2626",
    success: "#16a34a",
  },
} as const;

const dark = {
  ...shared,
  colors: {
    background: "#09090b",
    surface: "#18181b",
    surfaceRaised: "#27272a",
    border: "#27272a",
    text: "#fafafa",
    textMuted: "#a1a1aa",
    textInverted: "#09090b",
    accent: "#3b82f6",
    danger: "#ef4444",
    success: "#22c55e",
  },
} as const;

const themes = { light, dark } as const;

const breakpoints = { xs: 0, sm: 360, md: 480, lg: 768, xl: 1024 } as const;

type AppThemes = typeof themes;
type AppBreakpoints = typeof breakpoints;

declare module "react-native-unistyles" {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
  themes,
  breakpoints,
  settings: { adaptiveThemes: true },
});
