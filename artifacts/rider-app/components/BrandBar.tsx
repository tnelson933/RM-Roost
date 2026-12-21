import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { RoostLogo } from "@/components/RoostLogo";
import { RmCashWidget } from "@/components/RmCashWidget";
import { useRiderAuth } from "@/context/AuthContext";

// ─── Profile Avatars ──────────────────────────────────────────────────────────

const PALETTE = [
  "#B30000", "#2563eb", "#1A8409", "#d97706",
  "#7c3aed", "#0891b2", "#be185d", "#b45309",
];

function nameColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

const CIRCLE = 24;

function ProfileAvatars() {
  const { activeProfiles, isAuthenticated } = useRiderAuth();
  const colors = useColors();

  if (!isAuthenticated || activeProfiles.length === 0) return null;

  const MAX = 3;
  const shown = activeProfiles.slice(0, MAX);
  const overflow = activeProfiles.length - MAX;

  return (
    <View style={pa.row}>
      {shown.map((p, idx) => {
        const bg = nameColor(`${p.firstName}${p.lastName}`);
        const ini = initials(p.firstName, p.lastName);
        return (
          <View
            key={p.id}
            style={[
              pa.circle,
              {
                backgroundColor: bg,
                borderColor: colors.chrome,
                marginLeft: idx === 0 ? 0 : -7,
                zIndex: MAX - idx,
              },
            ]}
          >
            <Text style={pa.text}>{ini}</Text>
          </View>
        );
      })}
      {overflow > 0 && (
        <View
          style={[
            pa.circle,
            { backgroundColor: colors.mutedForeground, borderColor: colors.chrome, marginLeft: -7, zIndex: 0 },
          ]}
        >
          <Text style={pa.text}>+{overflow}</Text>
        </View>
      )}
    </View>
  );
}

const pa = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 6,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  text: {
    fontSize: 8,
    fontWeight: "800",
    fontFamily: "Roboto_700Bold",
    color: "#fff",
    letterSpacing: 0.2,
  },
});

// ─── BrandBar ─────────────────────────────────────────────────────────────────

/**
 * Top padding for the container that holds the BrandBar: as high as the logo row
 * can sit. On phones with a notch or island the status bar's clock and icons end
 * well above the bottom of the safe-area inset, so the row tucks up under them.
 */
export function brandBarTop(insetTop: number) {
  return insetTop > 40 ? insetTop - 14 : insetTop + 4;
}

export function BrandBar() {
  const colors = useColors();
  const router = useRouter();
  return (
    <View style={styles.row}>
      {/* Black backing for the logo row: bleeds to the screen's top and side edges. */}
      <View pointerEvents="none" style={[styles.backing, { backgroundColor: colors.chrome }]} />
      <View style={styles.left}>
        <RoostLogo height={52} color={colors.onChrome} />
      </View>

      <View style={styles.right}>
        <ProfileAvatars />
        <View>
          {/* Red racing stripe: leans 18 degrees to the right, runs under RM Cash and off the screen edge. */}
          <View pointerEvents="none" style={[styles.stripe, { backgroundColor: colors.primary }]} />
          <TouchableOpacity onPress={() => router.push("/rm-cash")} activeOpacity={0.7}>
            <RmCashWidget />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    // The black row ends at the bottom edge of the red stripe.
    paddingBottom: 4,
    marginBottom: 12,
  },
  backing: {
    position: "absolute",
    top: -200,
    left: -100,
    right: -100,
    bottom: 0,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
  },
  stripe: {
    position: "absolute",
    // Runs up past the top of the screen. The skew pivots on the box's center, so the
    // extra 200 of height is offset by moving the left edge in by tan(18deg) * 100.
    top: -210,
    bottom: -10,
    left: 14,
    right: -260,
    transform: [{ skewX: "-18deg" }],
  },
});
