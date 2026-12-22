import { Feather } from "@expo/vector-icons";
import { PressableDim } from "@/components/PressableDim";
import React from "react";
import { Text, View } from "react-native";
import { GlassBlur } from "@/components/GlassBlur";
import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
  icon?: FeatherName;
}

/**
 * Race-themed empty state: an icon badge over a checkered strip, an uppercase
 * headline, and a clear next step.
 * `card` sits inside a list (glass box); `screen` fills an empty tab, straight on the photo.
 */
export function EmptyState({
  icon, title, message, primary, secondary, variant = "screen",
}: {
  icon: FeatherName;
  title: string;
  message: string;
  primary?: EmptyStateAction;
  secondary?: EmptyStateAction;
  variant?: "screen" | "card" | "compact";
}) {
  const colors = useColors();
  const card = variant === "card";
  // `screen` is drawn straight on the photo; `card` is a glass box.
  const ink = card ? colors.foreground : colors.onGround;
  const inkMuted = card ? colors.mutedForeground : colors.onGroundMuted;

  // Compact: a single-row card for lists on busy screens (Home)
  if (variant === "compact") {
    return (
      <View style={{
        marginHorizontal: 16, marginBottom: 20, borderRadius: 14, backgroundColor: colors.cardOverlay,
        ...colors.glassEdge, padding: 14, flexDirection: "row", alignItems: "center", gap: 12,
      }}>
        <GlassBlur />
        <View style={{
          width: 44, height: 44, borderRadius: 22, backgroundColor: colors.chip,
          alignItems: "center", justifyContent: "center",
        }}>
          <Feather name={icon} size={19} color={colors.onChip} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, color: colors.foreground, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.6, textTransform: "uppercase" }} numberOfLines={1}>
            {title}
          </Text>
          <Text style={{ marginTop: 2, fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", lineHeight: 16 }} numberOfLines={2}>
            {message}
          </Text>
        </View>
        {primary && (
          <PressableScale
            onPress={primary.onPress}
            accessibilityRole="button"
            hitSlop={6}
            style={{
              flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primary,
              borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12,
            }}
          >
            <Text style={{ color: colors.primaryForeground, fontSize: 13, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.6, textTransform: "uppercase" }}>{primary.label}</Text>
            <Feather name={primary.icon ?? "arrow-right"} size={12} color={colors.primaryForeground} />
          </PressableScale>
        )}
      </View>
    );
  }

  return (
    <View
      style={card
        ? { marginHorizontal: 16, marginBottom: 24, borderRadius: 14, backgroundColor: colors.cardOverlay, ...colors.glassEdge, paddingVertical: 22, paddingHorizontal: 20, alignItems: "center" }
        : { alignItems: "center", paddingHorizontal: 32, paddingTop: 36, paddingBottom: 24 }}
    >
      {card && <GlassBlur />}
      {/* Icon badge */}
      <View style={{ width: 200, height: card ? 76 : 96, alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
        <View style={{
          width: card ? 56 : 72, height: card ? 56 : 72, borderRadius: 999,
          backgroundColor: card ? colors.chip : colors.control,
          alignItems: "center", justifyContent: "center",
        }}>
          <Feather name={icon} size={card ? 24 : 30} color={card ? colors.onChip : colors.onControl} />
        </View>
      </View>

      {/* Checkered strip */}
      <View style={{ marginBottom: 12, opacity: 0.35 }}>
        {[0, 1].map(row => (
          <View key={row} style={{ flexDirection: "row" }}>
            {Array.from({ length: 10 }).map((_, i) => (
              <View key={i} style={{ width: 7, height: 7, backgroundColor: (i + row) % 2 === 0 ? ink : "transparent" }} />
            ))}
          </View>
        ))}
      </View>

      <Text style={{ fontSize: card ? 16 : 19, color: ink, fontFamily: "Barlow_600SemiBold", letterSpacing: 1, textTransform: "uppercase", textAlign: "center" }}>
        {title}
      </Text>
      <Text style={{ marginTop: 6, fontSize: 14, color: inkMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 20, maxWidth: 320 }}>
        {message}
      </Text>

      {primary && (
        <PressableScale
          onPress={primary.onPress}
          accessibilityRole="button"
          style={{
            marginTop: 16, flexDirection: "row", alignItems: "center", gap: 8,
            backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 22,
          }}
        >
          <Text style={{ color: colors.primaryForeground, fontSize: 15, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.8, textTransform: "uppercase" }}>{primary.label}</Text>
          <Feather name={primary.icon ?? "arrow-right"} size={16} color={colors.primaryForeground} />
        </PressableScale>
      )}
      {secondary && (
        <PressableDim onPress={secondary.onPress} hitSlop={8} style={{ marginTop: 12 }}>
          <Text style={{ color: ink, fontSize: 13, fontFamily: "Roboto_700Bold", textDecorationLine: "underline" }}>{secondary.label}</Text>
        </PressableDim>
      )}
    </View>
  );
}
