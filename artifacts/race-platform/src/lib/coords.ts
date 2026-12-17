// GPS coordinates as organizers type or paste them: "39.7392, -104.9903"
// (Google Maps' copy), "39.7392 -104.9903", or with N/S/E/W letters
// ("39.7392° N, 104.9903° W"). Same range rules as the server
// (api-server/src/lib/eventLocation.ts).

export interface Coords { lat: number; lng: number }

function part(text: string, positive: "N" | "E", negative: "S" | "W"): number | null {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NSEW])?\s*$/i.exec(text);
  if (!m) return null;
  let n = Number(m[1]);
  const letter = m[2]?.toUpperCase();
  if (letter) {
    if (letter !== positive && letter !== negative) return null;
    if (n < 0) return null;
    if (letter === negative) n = -n;
  }
  return Number.isFinite(n) ? n : null;
}

/** The coordinates in the text, or null when it isn't a latitude and longitude. */
export function parseCoords(text: string | null | undefined): Coords | null {
  if (!text) return null;
  const pieces = text.trim().split(/\s*,\s*|\s+(?=-?\d)/);
  if (pieces.length !== 2) return null;
  const lat = part(pieces[0], "N", "S");
  const lng = part(pieces[1], "E", "W");
  if (lat == null || lng == null) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/** "39.739200, -104.990300": six places is about 4 inches, plenty for a gate. */
export function formatCoords(c: Coords): string {
  return `${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`;
}

export const COORDS_HELP = "Latitude, longitude, like 39.739236, -104.990251";
export const COORDS_INVALID = "Enter latitude and longitude, like 39.739236, -104.990251, or drop a pin on the map.";
