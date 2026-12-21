import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { RoostLogo } from "@/components/RoostLogo";

const RM_RED = "#B30000";
const BLACK = "#000000";

/**
 * The opening animation, drawn over the app once the native splash image goes away.
 * The logo starts where the native image left it, a dark gray track photo and a
 * spotlight come up behind it, a red stripe sweeps across, and the whole thing fades
 * to reveal the app. With Reduce Motion on, it only fades.
 */
export function AnimatedSplash({ onDone }: { onDone?: () => void }) {
  const { width, height } = useWindowDimensions();
  const [gone, setGone] = useState(false);

  const stripe = useRef(new Animated.Value(0)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const overlay = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let cancelled = false;
    const finish = () => {
      if (cancelled) return;
      setGone(true);
      onDone?.();
    };

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          stripe.setValue(1);
          logo.setValue(1);
          Animated.timing(overlay, { toValue: 0, duration: 250, delay: 500, useNativeDriver: true }).start(finish);
          return;
        }
        Animated.sequence([
          Animated.parallel([
            Animated.timing(stripe, {
              toValue: 1,
              duration: 520,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(logo, {
              toValue: 1,
              duration: 560,
              delay: 180,
              easing: Easing.inOut(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
          Animated.delay(520),
          Animated.timing(overlay, {
            toValue: 0,
            duration: 320,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(finish);
      });

    return () => {
      cancelled = true;
    };
  }, [logo, onDone, overlay, stripe]);

  if (gone) return null;

  const stripeWidth = width * 0.62;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.root, { opacity: overlay }]}
    >
      {/* The track photo from the other pages, in dark gray. It fades in, since the native splash image is plain black. */}
      <Animated.Image
        source={require("../assets/images/dirt-background-gray.jpg")}
        resizeMode="cover"
        style={[
          StyleSheet.absoluteFill,
          styles.photo,
          { opacity: logo.interpolate({ inputRange: [0, 1], outputRange: [0, 0.32] }) },
        ]}
      />
      {/* A spotlight on the ground behind the logo. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: logo }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="splashSpot" cx="50%" cy="50%" rx="75%" ry="34%" gradientUnits="objectBoundingBox">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.34} />
              <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0.12} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#splashSpot)" />
        </Svg>
      </Animated.View>
      {/* The header's red stripe, at full height: it slides in from the right. */}
      <Animated.View
        style={[
          styles.stripe,
          {
            width: stripeWidth,
            height: height * 1.4,
            top: -height * 0.2,
            right: -stripeWidth * 0.45,
            transform: [
              { translateX: stripe.interpolate({ inputRange: [0, 1], outputRange: [stripeWidth * 1.4, 0] }) },
              { skewX: "-18deg" },
            ],
          },
        ]}
      />
      {/* Same size and place as the logo in the native splash image, so there is no jump. */}
      <Animated.View
        style={{
          transform: [
            { scale: logo.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.05, 1] }) },
            { scale: overlay.interpolate({ inputRange: [0, 1], outputRange: [1.1, 1] }) },
          ],
        }}
      >
        <View style={styles.logoBacking}>
          <RoostLogo height={width * 0.5} color="#FFFFFF" />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: BLACK,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    zIndex: 1000,
  },
  photo: { width: "100%", height: "100%" },
  stripe: {
    position: "absolute",
    backgroundColor: RM_RED,
  },
  logoBacking: {
    alignItems: "center",
    justifyContent: "center",
  },
});
