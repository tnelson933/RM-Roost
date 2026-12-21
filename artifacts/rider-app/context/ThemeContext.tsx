import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance, Platform } from "react-native";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type ThemePreference = "light" | "dark";

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  resolvedScheme: "light" | "dark";
}

// Dark is the default: the race theme the brand art is designed for.
const ThemeContext = createContext<ThemeContextValue>({
  preference: "dark",
  setPreference: () => {},
  resolvedScheme: "dark",
});

const STORAGE_KEY = "rider_theme_preference";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>("dark");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored === "light" || stored === "dark") {
        setPreferenceState(stored);
      }
      setReady(true);
    });
  }, []);

  const setPreference = useCallback((p: ThemePreference) => {
    setPreferenceState(p);
    AsyncStorage.setItem(STORAGE_KEY, p);
  }, []);

  const resolvedScheme: "light" | "dark" = preference;

  // Keep native chrome (keyboard, alerts, system tab bar) in step with the app theme.
  useEffect(() => {
    if (!ready || Platform.OS === "web") return;
    Appearance.setColorScheme(preference);
  }, [preference, ready]);

  if (!ready) return null;

  return (
    <ThemeContext.Provider value={{ preference, setPreference, resolvedScheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
