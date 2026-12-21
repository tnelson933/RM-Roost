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
     * A tinted fill: `color` at the two-digit hex `alpha`. In light mode it is
     * translucent, as before. In dark mode it is the same tint flattened onto
     * the panel color, so the fill is opaque and its text stays readable
     * when the box sits on the ground instead of inside a panel.
     */
    tint: (color: string, alpha: string) => (isDark ? flatten(color, alpha, palette.card) : color + alpha),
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
