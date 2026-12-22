import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { RoostLogo } from "@/components/RoostLogo";

const RM_RED = "#B30000";
const BLACK = "#000000";
/** How large the logo is when it first appears, relative to its resting size. */
const START_ZOOM = 2.17;
/** Asked once, as the app loads, so the animation can start the instant the launch image goes away. */
const reduceMotion = AccessibilityInfo.isReduceMotionEnabled().catch(() => false);

/**
 * The opening animation, drawn over the app once the native splash image goes away.
 * That image (assets/images/splash-full.png) is plain black, so nothing is seen
 * standing still: the dark gray track photo, the spotlight and the logo all come in
 * together, the logo oversized and already pulling back as a red stripe sweeps
 * across, and the whole thing fades to reveal the app. With Reduce Motion on, it only fades.
 */
export function AnimatedSplash({ onDone, hold = false }: { onDone?: () => void; hold?: boolean }) {
  const { width, height } = useWindowDimensions();
  const [gone, setGone] = useState(false);

  const stripe = useRef(new Animated.Value(0)).current;
  const logo = useRef(new Animated.Value(0)).current;
  const overlay = useRef(new Animated.Value(1)).current;
  // Nothing but black is in the native image; the photo, spotlight and logo fade in as the move starts.
  const logoIn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // While the app is still loading, sit on the first frame (plain black, like the native splash image).
    if (hold) return;
    let cancelled = false;
    const finish = () => {
      if (cancelled) return;
      setGone(true);
      onDone?.();
    };

    reduceMotion
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          stripe.setValue(1);
          logo.setValue(1);
          logoIn.setValue(1);
          Animated.timing(overlay, { toValue: 0, duration: 250, delay: 500, useNativeDriver: true }).start(finish);
          return;
        }
        Animated.sequence([
          Animated.parallel([
            Animated.timing(logoIn, { toValue: 1, duration: 160, useNativeDriver: true }),
            Animated.timing(stripe, {
              toValue: 1,
              duration: 520,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(logo, {
              toValue: 1,
              duration: 760,
              easing: Easing.out(Easing.cubic),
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
  }, [hold, logo, logoIn, onDone, overlay, stripe]);

  if (gone) return null;

  const stripeWidth = width * 0.62;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.root, { opacity: overlay }]}
    >
      {/* The track photo from the other pages, in dark gray; it fades in as the animation starts. */}
      <Animated.Image
        source={require("../assets/images/dirt-background-gray.jpg")}
        resizeMode="cover"
        fadeDuration={0}
        style={[StyleSheet.absoluteFill, styles.photo, { opacity: Animated.multiply(logoIn, 0.32) }]}
      />
      {/* A pool of light on the ground just under the logo: wide and shallow, like a spotlight hitting the dirt. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: logoIn }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="splashSpot" cx="50%" cy="63%" rx="62%" ry="11%" gradientUnits="objectBoundingBox">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.6} />
              <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0.28} />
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
      {/* Appears oversized and cropped by the screen, already pulling back to its resting size. */}
      <Animated.View
        style={{
          opacity: logoIn,
          transform: [
            { scale: logo.interpolate({ inputRange: [0, 1], outputRange: [START_ZOOM, 1] }) },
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
  // A soft, dark drop shadow so the logo lifts off the photo.
  logoBacking: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.7,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
  },
});
