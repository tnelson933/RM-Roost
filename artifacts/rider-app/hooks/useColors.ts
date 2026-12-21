import type { ViewStyle } from "react-native";

import colors from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";

/**
 * Returns the design tokens for the active color scheme.
 *
 * The scheme is the rider's Appearance choice (Profile → Appearance), held in
 * ThemeContext. The returned object contains all color tokens for that palette
 * plus scheme-independent values like `radius`.
 */
export function useColors() {
  const { resolvedScheme } = useTheme();
  const isDark = resolvedScheme === "dark";
  const palette = isDark ? colors.dark : colors.light;
  return {
    ...palette,
    radius: colors.radius,
    /**
     * A tinted fill: `color` at the two-digit hex `alpha`, flattened onto the
     * panel color so the fill is opaque. Its text then stays readable wherever
     * the box sits: inside a panel, on the screen ground or on a black header.
     */
    /**
     * The same fill as `tint`, as a style to spread into a style object. In
     * dark mode a small brand-red mark is solid RM Red.
     */
    tintFill: (color: string, alpha: string): ViewStyle => {
      if (isDark && color.toUpperCase() === palette.primary && parseInt(alpha, 16) >= 0x15) {
        return { backgroundColor: palette.primary };
      }
      if (isDark && color.toUpperCase() === palette.primary) return { backgroundColor: palette.muted };
      return { backgroundColor: flatten(color, alpha, palette.card) };
    },
    tint: (color: string, alpha: string) => {
      // A red tint on charcoal reads as a muddy dark red. In dark mode the
      // brand-red tints become solid RM Red for small marks (icon boxes, chips,
      // badges) and the neutral quiet fill for the fainter tints used behind
      // whole rows and banners.
      if (isDark && color.toUpperCase() === palette.primary) {
        return parseInt(alpha, 16) >= 0x15 ? palette.primary : palette.muted;
      }
      return flatten(color, alpha, palette.card);
    },
  };
}

function flatten(color: string, alpha: string, base: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  const under = /^#([0-9a-f]{6})$/i.exec(base)?.[1];
  if (!hex || !under) return color + alpha;
  const a = parseInt(alpha, 16) / 255;
  const channel = (i: number) =>
    Math.round(parseInt(hex.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}
