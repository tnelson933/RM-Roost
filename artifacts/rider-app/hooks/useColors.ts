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
  const palette = resolvedScheme === "dark" ? colors.dark : colors.light;
  return { ...palette, radius: colors.radius };
}
