import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";

/** Gold for every podium finish (P1–P3); null off the podium. P1 is told apart by its trophy. */
export function podiumColor(position: number | null | undefined): string | null {
  if (position === 1) return "#F5B700"; // gold
  if (position === 2) return "#C9D1DB"; // silver
  if (position === 3) return "#CD7F32"; // bronze
  return null;
}

/** Deeper podium shades for text on a light background, where pale silver/gold wash out. */
export function podiumTextColor(position: number | null | undefined, dark: boolean): string | null {
  if (dark) return podiumColor(position);
  if (position === 1) return "#B8860B";
  if (position === 2) return "#6B7280";
  if (position === 3) return "#9A5B1E";
  return null;
}

/** Parse a "P2"-style finish label into a position (plain numbers are counts, not finishes). */
export function parsePosition(value: string | number | null | undefined): number | null {
  if (typeof value === "number") return null;
  const m = /^P(\d+)$/.exec(String(value ?? "").trim());
  return m ? Number(m[1]) : null;
}

/**
 * Finishing position as a badge: metallic on the podium (with a trophy on P1),
 * a neutral chip elsewhere and for DNF/DNS.
 */
export function PositionBadge({
  position, dnf, dns, size = "md",
}: { position: number | null | undefined; dnf?: boolean; dns?: boolean; size?: "sm" | "md" | "lg" }) {
  const colors = useColors();
  const dims = { sm: { h: 24, px: 9, fs: 12 }, md: { h: 30, px: 11, fs: 15 }, lg: { h: 52, px: 14, fs: 26 } }[size];
  if (dnf || dns) {
    return (
      <View style={{ height: dims.h, paddingHorizontal: dims.px, borderRadius: 6, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: dims.fs - 2, color: colors.onChip, fontFamily: "Roboto_700Bold", letterSpacing: 0.5 }}>{dnf ? "DNF" : "DNS"}</Text>
      </View>
    );
  }
  if (position == null) return null;
  const metal = podiumColor(position);
  return (
    <View style={{
      height: dims.h, minWidth: dims.h, paddingHorizontal: dims.px, borderRadius: 6,
      // Podium (P1–P3) gets its metal; P4 and back are a neutral chip, so a
      // normal finish never reads like an error in brand red.
      backgroundColor: metal ?? colors.chip, flexDirection: "row", gap: 4,
      alignItems: "center", justifyContent: "center",
    }}>
      {position === 1 && size !== "sm" && <Feather name="award" size={dims.fs - 2} color="#242424" />}
      <Text style={{ fontSize: dims.fs, color: metal ? "#242424" : colors.onChip, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.3, fontVariant: ["tabular-nums"] }}>
        P{position}
      </Text>
    </View>
  );
}

/**
 * Big-number stat tile that sits directly on the photo, with a thin accent rule
 * on top. A "P1"–"P3" value takes its podium color.
 */
export function StatTile({
  value, label, onPress, highlight, compact,
}: { value: string | number; label: string; onPress?: () => void; highlight?: boolean; compact?: boolean }) {
  const colors = useColors();
  // The tile is the dark `control` fill in both themes, so the bright podium metals read on it.
  const metal = podiumColor(parsePosition(value));
  const body = (
    <>
      <View style={{ position: "absolute", top: 0, left: 14, right: 14, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: metal ?? colors.primary }} />
      <Text
        style={{ fontSize: compact ? 22 : 30, color: metal ?? colors.onControl, fontFamily: "Barlow_600SemiBold", letterSpacing: -0.5 }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={{ fontSize: 12, color: colors.onControlMuted, fontFamily: "Barlow_600SemiBold", marginTop: 2, textTransform: "uppercase", letterSpacing: 1 }} numberOfLines={1}>
        {label}
      </Text>
      {onPress && <Feather name="chevron-right" size={12} color={colors.onControlMuted} style={{ position: "absolute", right: 7, top: 9 }} />}
    </>
  );
  const style = {
    flex: 1, backgroundColor: colors.control, borderRadius: 10, paddingVertical: compact ? 12 : 16, paddingHorizontal: 8,
    alignItems: "center" as const, overflow: "hidden" as const,
  };
  return onPress ? (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} scaleTo={0.95} style={style}>{body}</PressableScale>
  ) : (
    <View style={style}>{body}</View>
  );
}
