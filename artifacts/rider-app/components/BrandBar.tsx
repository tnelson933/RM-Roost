import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColors } from "@/hooks/useColors";
import { RoostLogo } from "@/components/RoostLogo";
import { RmCashWidget } from "@/components/RmCashWidget";
import { useRiderAuth } from "@/context/AuthContext";

// ─── Profile Avatars ──────────────────────────────────────────────────────────

/** The logo row is black in both light and dark mode, with a white logo. */
const BAR = "#000000";
const ON_BAR = "#FFFFFF";

/** Every rider gets the same gold badge: the gold the app already uses for first place. */
const AVATAR_GOLD = "#f59e0b";
const AVATAR_INK = "#242424";

function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

const CIRCLE = 24;

function ProfileAvatars() {
  const { activeProfiles, isAuthenticated } = useRiderAuth();

  if (!isAuthenticated || activeProfiles.length === 0) return null;

  const MAX = 3;
  const shown = activeProfiles.slice(0, MAX);
  const overflow = activeProfiles.length - MAX;

  return (
    <View style={pa.row}>
      {shown.map((p, idx) => {
        const ini = initials(p.firstName, p.lastName);
        return (
          <View
            key={p.id}
            style={[
              pa.circle,
              {
                backgroundColor: AVATAR_GOLD,
                borderColor: BAR,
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
            { backgroundColor: AVATAR_GOLD, borderColor: BAR, marginLeft: -7, zIndex: 0 },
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
    color: AVATAR_INK,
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
  const navigation = useNavigation();
  const [focused, setFocused] = useState(navigation.isFocused());
  useEffect(() => {
    setFocused(navigation.isFocused());
    const onFocus = navigation.addListener("focus", () => setFocused(true));
    const onBlur = navigation.addListener("blur", () => setFocused(false));
    return () => {
      onFocus();
      onBlur();
    };
  }, [navigation]);
  return (
    <View style={styles.row}>
      {/* White clock and icons over the black bar, only while this screen is the one showing. */}
      {focused ? <StatusBar style="light" /> : null}
      {/* Black backing for the logo row: bleeds to the screen's top and side edges. */}
      <View pointerEvents="none" style={[styles.backing, { backgroundColor: BAR }]} />
      <View style={styles.left}>
        <RoostLogo height={46} color={ON_BAR} />
      </View>

      <View style={styles.right}>
        <ProfileAvatars />
        <View>
          {/* Red racing stripe: leans 18 degrees to the right, runs under RM Cash and off the screen edge. */}
          <View pointerEvents="none" style={[styles.stripe, { backgroundColor: colors.primary }]} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="RM Cash balance" onPress={() => router.push("/rm-cash")} activeOpacity={0.7}>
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
    // The logo keeps its top edge and is a little shorter than the row, which leaves
    // clear space between it and the bottom edge of the bar.
    height: 52,
    alignItems: "flex-start",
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
    bottom: -11,
    left: 14,
    right: -260,
    transform: [{ skewX: "-18deg" }],
  },
});
