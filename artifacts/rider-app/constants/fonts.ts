/**
 * Brand type (Rocky Mountain ATV/MC Design System): Barlow for display text
 * (titles, uppercase labels, positions and big numbers), Roboto for body text.
 * Loaded in app/_layout.tsx. The design uses one upright display face (Barlow
 * 600), so every display key maps to it.
 */
export const fonts = {
  regular: "Roboto_400Regular",
  medium: "Roboto_500Medium",
  semibold: "Roboto_700Bold",
  bold: "Roboto_700Bold",
  display: "Barlow_600SemiBold",
  displayHeavy: "Barlow_600SemiBold",
  displayItalic: "Barlow_600SemiBold",
} as const;
