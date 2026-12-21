import { Feather } from "@expo/vector-icons";
import React from "react";
import { Image, Text, View } from "react-native";

import { GlassBlur } from "@/components/GlassBlur";
import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";
import type { LoadedImage } from "@/hooks/useLoadedImage";
import { openInApp } from "@/lib/inAppBrowser";
import { websiteLabel } from "@/lib/clubWebsite";

/** Who's putting the race on: the club's logo and a link to its website, whichever it has. */
export function EventHost({ clubName, logo, website }: {
  clubName: string | null;
  logo: LoadedImage | null;
  /** Already checked by clubWebsiteUrl. */
  website: string | null;
}) {
  const colors = useColors();
  if (!logo && !website) return null;
  return (
    <View style={{
      marginHorizontal: 16, marginBottom: 12, padding: 14, gap: 14, flexDirection: "row", alignItems: "center",
      borderRadius: 14, backgroundColor: colors.cardOverlay, ...colors.glassEdge,
    }}>
      <GlassBlur />
      {logo && (
        // Logos are made for white paper, so they sit on white in the dark theme too.
        <View style={{ width: 64, height: 64, borderRadius: 10, padding: 6, backgroundColor: "#FFFFFF" }}>
          <Image source={{ uri: logo.uri }} style={{ flex: 1 }} resizeMode="contain" accessibilityIgnoresInvertColors
            accessible accessibilityRole="image" accessibilityLabel={clubName ? `${clubName} logo` : "Club logo"} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 1 }}>Hosted by</Text>
        <Text style={{ fontSize: 16, color: colors.foreground, fontFamily: "Roboto_700Bold" }}>{clubName ?? "The organizer"}</Text>
        {website && (
          <PressableScale
            onPress={() => void openInApp(website)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={`${clubName ?? "Club"} website, ${websiteLabel(website)}`}
            style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, minHeight: 32, maxWidth: "100%" }}
          >
            <Feather name="globe" size={14} color={colors.accentText} />
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, color: colors.accentText, fontFamily: "Roboto_700Bold", textDecorationLine: "underline" }}>
              {websiteLabel(website)}
            </Text>
            <Feather name="external-link" size={12} color={colors.mutedForeground} />
          </PressableScale>
        )}
      </View>
    </View>
  );
}
