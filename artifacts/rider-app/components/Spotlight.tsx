import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { useTheme } from "@/context/ThemeContext";

/**
 * A soft pool of light over the page in dark mode, like a spotlight on the
 * black ground. It is drawn over the screen and lets every touch through.
 */
export function Spotlight() {
  const { resolvedScheme } = useTheme();
  if (resolvedScheme !== "dark") return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="spot" cx="50%" cy="38%" rx="95%" ry="48%" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.13} />
            <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0.04} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#spot)" />
      </Svg>
    </View>
  );
}
