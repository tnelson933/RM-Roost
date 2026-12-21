import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";

import { parseSavedStyles, type RaceStyle } from "@/lib/raceStyles";

const STORAGE_KEY = "near_me_race_styles";

/** The race styles picked on Near Me, remembered on this phone. */
export function useRaceStyleFilter(): [RaceStyle[], (next: RaceStyle[]) => void] {
  const [picked, setPicked] = useState<RaceStyle[]>([]);
  const touched = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => { if (!touched.current) setPicked(parseSavedStyles(raw)); })
      .catch(() => {});
  }, []);
  const save = useCallback((next: RaceStyle[]) => {
    touched.current = true;
    setPicked(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);
  return [picked, save];
}
