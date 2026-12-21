import { useFonts } from "expo-font";
import { setBaseUrl } from "@workspace/api-client-react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AuthProvider, useRiderAuth } from "@/context/AuthContext";
import { RockyChatProvider } from "@/context/RockyChatContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { useColors } from "@/hooks/useColors";

// Set API base URL for generated hooks (public endpoints like events list)
setBaseUrl(`https://${process.env.EXPO_PUBLIC_DOMAIN ?? ""}`);

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  const { isAuthenticated, isLoading } = useRiderAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;
    const inLoginScreen = segments[0] === "login";
    if (!isAuthenticated && !inLoginScreen) {
      router.replace("/login" as any);
    } else if (isAuthenticated && inLoginScreen) {
      router.replace("/(tabs)" as any);
    }
  }, [isAuthenticated, isLoading, segments]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false, animation: "fade" }} />
      <Stack.Screen name="mechanic" options={{ headerShown: false, animation: "slide_from_bottom" }} />
      <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="result/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="rider/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="rider/new" options={{ headerShown: false }} />
    </Stack>
  );
}

/**
 * The panel color runs behind the status bar on every screen, so in dark mode
 * black bleeds off the top of the app whether or not the screen has a header,
 * and the status bar's clock and icons stay readable.
 */
function StatusBarBand() {
  const colors = useColors();
  const { resolvedScheme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <>
      <StatusBar style={resolvedScheme === "dark" ? "light" : "dark"} />
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: colors.chrome }}
      />
    </>
  );
}

export default function RootLayout() {
  // RM design system type: Barlow 600 for display, Roboto for everything else.
  const [fontsLoaded, fontError] = useFonts({
    Barlow_600SemiBold: require("../assets/fonts/Barlow_600SemiBold.ttf"),
    Roboto_400Regular: require("../assets/fonts/Roboto_400Regular.ttf"),
    Roboto_500Medium: require("../assets/fonts/Roboto_500Medium.ttf"),
    Roboto_700Bold: require("../assets/fonts/Roboto_700Bold.ttf"),
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <RockyChatProvider>
                <GestureHandlerRootView>
                  <KeyboardProvider>
                    <RootLayoutNav />
                    <StatusBarBand />
                  </KeyboardProvider>
                </GestureHandlerRootView>
              </RockyChatProvider>
            </AuthProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
