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
  // Brand-red tints are not drawn as pink (light) or muddy dark red (dark).
  // Small marks (icon boxes, chips, badges) are solid RM Red in dark mode and a
  // neutral gray in light mode; the fainter tints behind whole rows and banners
  // use the neutral quiet fill in both.
  const tint = (color: string, alpha: string) => {
    if (color.toUpperCase() === palette.primary) {
      if (parseInt(alpha, 16) < 0x15) return palette.muted;
      return isDark ? palette.primary : palette.border;
    }
    return flatten(color, alpha, palette.card);
  };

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
    /**
     * The edge of a glass box (`cardOverlay`): a faint light rim, the same all the way
     * around so it follows the rounded corners cleanly. Light mode has no rim: the
     * box is solid white with a soft drop shadow.
     */
    glassEdge: (isDark
      ? { borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", overflow: "hidden" }
      : {
          borderWidth: 0,
          boxShadow: "0px 2px 8px 0px rgba(0,0,0,0.28)",
        }) as ViewStyle,
    /**
     * A text field that sits directly on the photo instead of inside a card. Light mode
     * makes it solid white with the card shadow, because the gray field fill disappears
     * against the over-exposed photo. Dark mode keeps the plain white field.
     */
    groundField: (isDark
      ? { backgroundColor: palette.field }
      : { backgroundColor: "#FFFFFF", boxShadow: "0px 2px 8px 0px rgba(0,0,0,0.28)" }) as Pick<
      ViewStyle,
      "backgroundColor" | "boxShadow"
    >,
    tintFill: (color: string, alpha: string): ViewStyle => ({
      // A small brand-red mark is solid RM Red in both modes; its contents use `onMark`.
      backgroundColor:
        color.toUpperCase() === palette.primary && parseInt(alpha, 16) >= 0x15 ? palette.primary : tint(color, alpha),
    }),
    tint,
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
