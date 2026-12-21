import React from "react";
import { Image, StyleSheet } from "react-native";

import { useTheme } from "@/context/ThemeContext";

/**
 * A low shot of a track behind the page, for the glass boxes to sit on. Goes
 * first inside a screen's root view. Dark mode shows the photo faintly over
 * black; light mode uses a pale gray, single-tone version of the same photo.
 */
export function DirtBackground() {
  const { resolvedScheme } = useTheme();
  const dark = resolvedScheme === "dark";
  return (
    <Image
      source={
        dark
          ? require("../assets/images/dirt-background.jpg")
          : require("../assets/images/dirt-background-light.jpg")
      }
      resizeMode="cover"
      style={[StyleSheet.absoluteFill, styles.photo, { opacity: dark ? 0.4 : 1 }]}
    />
  );
}

const styles = StyleSheet.create({
  photo: { width: "100%", height: "100%" },
});
