import React from "react";
import { Text, View } from "react-native";

import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";
import { RACE_STYLES, toggleStyle, type RaceStyle } from "@/lib/raceStyles";

/** Race style chips: pick one or several; "All" clears them. */
export function RaceStyleFilter({ picked, onChange }: { picked: RaceStyle[]; onChange: (next: RaceStyle[]) => void }) {
  const colors = useColors();
  const chip = (label: string, on: boolean, onPress: () => void, a11y: React.ComponentProps<typeof PressableScale>) => (
    <PressableScale
      key={label}
      {...a11y}
      haptic
      onPress={onPress}
      hitSlop={4}
      style={{
        minHeight: 40, paddingHorizontal: 14, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1,
        backgroundColor: on ? colors.primary : colors.muted, borderColor: on ? colors.primary : colors.border,
      }}
    >
      <Text style={{ fontSize: 13, fontFamily: "Roboto_700Bold", color: on ? "#fff" : colors.foreground }}>{label}</Text>
    </PressableScale>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginHorizontal: 16, marginBottom: 12 }}>
      {chip("All", picked.length === 0, () => onChange([]), {
        accessibilityRole: "button", accessibilityLabel: "All race styles", accessibilityState: { selected: picked.length === 0 },
      })}
      {RACE_STYLES.map(s => {
        const on = picked.includes(s.key);
        return chip(s.label, on, () => onChange(toggleStyle(picked, s.key)), {
          accessibilityRole: "checkbox", accessibilityLabel: `${s.spoken} races`, accessibilityState: { checked: on },
        });
      })}
    </View>
  );
}
