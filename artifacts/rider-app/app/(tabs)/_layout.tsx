import { Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import palettes from "@/constants/colors";
import { CheckerStrip } from "@/components/CheckerStrip";
import { Spotlight } from "@/components/Spotlight";
import { haptics } from "@/lib/haptics";

// The bar is black in both light and dark mode, with the selected tab's icon and
// label in RM Red, so it always draws from the dark palette.
const BAR = palettes.dark;
// Height of the bar above the home-indicator inset.
const BAR_HEIGHT = 62;

/** One tab: icon over label, both in the highlight color when it is the selected tab. */
function TabItem({
  label,
  sf,
  feather,
  focused,
}: {
  focused: boolean;
  label: string;
  sf: React.ComponentProps<typeof SymbolView>["name"];
  feather: React.ComponentProps<typeof Feather>["name"];
}) {
  // Selected: white with an RM Red bar. Red text on the black bar is only 2.9:1.
  const color = focused ? "#FFFFFF" : "#A8A8A8";
  return (
    <View style={styles.item}>
      {/* Selected tab: a short red checkerboard, two squares high and twelve across. */}
      {focused && <CheckerStrip color="#B30000" square={3} style={styles.marker} />}
      {Platform.OS === "ios" ? (
        <SymbolView name={sf} tintColor={color} size={22} />
      ) : (
        <Feather name={feather} size={22} color={color} />
      )}
      <Text numberOfLines={1} style={[styles.label, { color }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    alignSelf: "stretch",
    borderRadius: 0,
    alignItems: "center",
    paddingTop: 8,
    gap: 2,
  },
  marker: { position: "absolute", top: 0, width: 36 },
  label: { fontSize: 11, fontFamily: "Roboto_500Medium" },
});

function ClassicTabLayout() {
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      // A light tap when switching tabs (not when re-tapping the current one).
      screenListeners={({ navigation }) => ({
        tabPress: () => { if (!navigation.isFocused()) haptics.light(); },
      })}
      screenOptions={{
        tabBarActiveTintColor: BAR.primary,
        tabBarInactiveTintColor: BAR.mutedForeground,
        tabBarShowLabel: false,
        tabBarIconStyle: { width: "100%", height: BAR_HEIGHT },
        tabBarItemStyle: { paddingTop: 0, paddingBottom: 0 },
        headerShown: false,
        tabBarStyle: {
          position: "absolute",
          backgroundColor: BAR.chrome,
          borderTopWidth: 0,
          elevation: 0,
          paddingTop: 0,
          paddingBottom: 0,
          height: isWeb ? 84 : BAR_HEIGHT + insets.bottom,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ focused }) => (
            <TabItem label="Home" sf="house" feather="home" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="my-races"
        options={{
          title: "My Races",
          tabBarIcon: ({ focused }) => (
            <TabItem label="My Races" sf="trophy" feather="award" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: "Results",
          tabBarIcon: ({ focused }) => (
            <TabItem label="Results" sf="flag.checkered" feather="flag" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="train"
        options={{
          title: "Train",
          tabBarIcon: ({ focused }) => (
            <TabItem label="Train" sf="figure.run" feather="activity" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ focused }) => (
            <TabItem label="Profile" sf="person.circle" feather="user" focused={focused} />
          ),
        }}
      />
    </Tabs>
    <Spotlight />
    </View>
  );
}

export default function TabLayout() {
  return <ClassicTabLayout />;
}
