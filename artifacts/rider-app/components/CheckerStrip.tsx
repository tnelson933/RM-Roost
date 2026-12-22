import React from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";

/**
 * A two-row strip of checkered-flag squares that fills the width it is given.
 * Decorative only, so it is hidden from screen readers.
 */
export function CheckerStrip({ color, square = 6, style }: {
  color: string;
  square?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const height = square * 2;
  return (
    <View
      style={[{ height, overflow: "hidden" }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height={height}>
        <Defs>
          <Pattern id="checker" width={height} height={height} patternUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={square} height={square} fill={color} />
            <Rect x={square} y={square} width={square} height={square} fill={color} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height={height} fill="url(#checker)" />
      </Svg>
    </View>
  );
}
