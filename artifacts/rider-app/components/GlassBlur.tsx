import { BlurView } from "expo-blur";
import React from "react";
import { StyleSheet } from "react-native";

import { useTheme } from "@/context/ThemeContext";

/**
 * Blurs the background photo behind a glass box so the text on it is easy to
 * read. Goes first inside the box, which clips it to its corners.
 */
export function GlassBlur() {
  const { resolvedScheme } = useTheme();
  // Light mode boxes are solid white, so there is nothing to blur behind them.
  if (resolvedScheme !== "dark") return null;
  return (
    <BlurView
      pointerEvents="none"
      intensity={22}
      tint="dark"
      style={StyleSheet.absoluteFill}
    />
  );
}
