import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const RM_RED = "#B30000";

/**
 * Rocky, the AI mechanic, as a round button in the lower right corner of a screen.
 * Tapping it opens the full-page chat. Goes last inside a screen's root view.
 */
export function RockyButton() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ask Rocky, your AI mechanic"
      onPress={() => router.push("/mechanic" as any)}
      hitSlop={6}
      style={({ pressed }) => [styles.button, {
        // The screen runs under the tab bar, so sit clear of it.
        bottom: insets.bottom + 72, opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <Feather name="tool" size={24} color="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    position: "absolute",
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: RM_RED,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
