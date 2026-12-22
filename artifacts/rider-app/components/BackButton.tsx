import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";

import { useColors } from "@/hooks/useColors";

/** The app's back control: a white arrow in a red circle. */
export function BackButton({
  onPress, label = "Back", disabled, style,
}: { onPress: () => void; label?: string; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary,
          alignItems: "center", justifyContent: "center", alignSelf: "flex-start", opacity: pressed ? 0.6 : 1,
        },
        style,
      ]}
    >
      <Feather name="arrow-left" size={18} color={colors.onMark} />
    </Pressable>
  );
}
