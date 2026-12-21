import { Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import palettes from "@/constants/colors";
import { Spotlight } from "@/components/Spotlight";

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
  color,
}: {
  label: string;
  sf: React.ComponentProps<typeof SymbolView>["name"];
  feather: React.ComponentProps<typeof Feather>["name"];
  color: string;
}) {
  return (
    <View style={styles.item}>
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
  label: { fontSize: 11, fontFamily: "Roboto_500Medium" },
});

function ClassicTabLayout() {
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";

  return (
    <View style={{ flex: 1 }}>
    <Tabs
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
          tabBarIcon: ({ color }) => (
            <TabItem label="Home" sf="house" feather="home" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="my-races"
        options={{
          title: "My Races",
          tabBarIcon: ({ color }) => (
            <TabItem label="My Races" sf="trophy" feather="award" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: "Results",
          tabBarIcon: ({ color }) => (
            <TabItem label="Results" sf="flag.checkered" feather="flag" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="train"
        options={{
          title: "Train",
          tabBarIcon: ({ color }) => (
            <TabItem label="Train" sf="figure.run" feather="activity" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color }) => (
            <TabItem label="Profile" sf="person.circle" feather="user" color={color} />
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
