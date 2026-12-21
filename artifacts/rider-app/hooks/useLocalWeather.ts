import * as Location from "expo-location";
import { useEffect, useState } from "react";

export type LocalWeather = {
  /** Degrees Fahrenheit, rounded. */
  temperature: number;
  /** Short description from the forecast, such as "Mostly Sunny". */
  conditions: string;
  isDaytime: boolean;
};

const NWS = "https://api.weather.gov";
const HEADERS = { Accept: "application/geo+json", "User-Agent": "RMRoostRiderApp" };
const FRESH_MS = 15 * 60 * 1000;

let cached: { at: number; weather: LocalWeather } | null = null;
/** One lookup at a time, shared by every screen that asks. */
let inFlight: Promise<LocalWeather | null> | null = null;

async function lookUp(): Promise<LocalWeather | null> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    // Ask once, the first time. A rider who has already said no is not asked again.
    if (permission.status === "undetermined" && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (permission.status !== "granted") return null;
    const position =
      (await Location.getLastKnownPositionAsync()) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
    if (!position) return null;
    const lat = position.coords.latitude.toFixed(2);
    const lon = position.coords.longitude.toFixed(2);

    const point = await fetch(`${NWS}/points/${lat},${lon}`, { headers: HEADERS });
    if (!point.ok) return null;
    const hourlyUrl: unknown = (await point.json())?.properties?.forecastHourly;
    if (typeof hourlyUrl !== "string" || !hourlyUrl.startsWith(`${NWS}/`)) return null;

    const hourly = await fetch(hourlyUrl, { headers: HEADERS });
    if (!hourly.ok) return null;
    const now = (await hourly.json())?.properties?.periods?.[0];
    if (typeof now?.temperature !== "number") return null;

    const fahrenheit = now.temperatureUnit === "C" ? (now.temperature * 9) / 5 + 32 : now.temperature;
    const weather: LocalWeather = {
      temperature: Math.round(fahrenheit),
      conditions: typeof now.shortForecast === "string" ? now.shortForecast : "",
      isDaytime: now.isDaytime !== false,
    };
    cached = { at: Date.now(), weather };
    return weather;
  } catch {
    // No weather is fine; the greeting stands on its own.
    return null;
  }
}

/**
 * Current conditions where the rider is, from the U.S. National Weather Service
 * (api.weather.gov: free, no key, U.S. locations only).
 *
 * It asks for location once if the rider has never been asked, and otherwise uses
 * whatever they already chose. The position is rounded to about a kilometer before it
 * is sent. Anything that goes wrong (no permission, no position, outside the U.S., no
 * network) leaves the result null, and the caller simply shows no weather.
 */
export function useLocalWeather(): LocalWeather | null {
  const [weather, setWeather] = useState<LocalWeather | null>(
    cached && Date.now() - cached.at < FRESH_MS ? cached.weather : null,
  );

  useEffect(() => {
    if (cached && Date.now() - cached.at < FRESH_MS) return;
    let cancelled = false;
    inFlight ??= lookUp().finally(() => {
      inFlight = null;
    });
    inFlight.then((result) => {
      if (!cancelled && result) setWeather(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return weather;
}
