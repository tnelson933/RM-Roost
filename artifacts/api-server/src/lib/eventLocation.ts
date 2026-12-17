// Where an event is: organizers give a street address or GPS coordinates
// (typed, or a pin dropped on a map). One of the two is required before the
// event leaves draft (owner request, 2026-12-17). Coordinates the organizer
// gave are kept as given; the address lookup only fills in coordinates when
// there are none of theirs.

export const EVENT_LOCATION_REQUIRED = "Enter the track's street address or its GPS coordinates.";
export const EVENT_COORDS_INVALID = "GPS coordinates must be a latitude from -90 to 90 and a longitude from -180 to 180.";

export type CoordsInput =
  | { kind: "absent" }
  | { kind: "clear" }
  | { kind: "set"; lat: number; lng: number }
  | { kind: "invalid" };

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Reads trackLat/trackLng from a request body: not sent, cleared (both null/empty), set, or bad. */
export function readCoordsInput(body: { trackLat?: unknown; trackLng?: unknown }): CoordsInput {
  const { trackLat, trackLng } = body;
  if (trackLat === undefined && trackLng === undefined) return { kind: "absent" };
  const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
  if (blank(trackLat) && blank(trackLng)) return { kind: "clear" };
  const lat = num(trackLat);
  const lng = num(trackLng);
  if (lat == null || lng == null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return { kind: "invalid" };
  // 0,0 is in the ocean: almost always an empty form, never a track.
  if (lat === 0 && lng === 0) return { kind: "invalid" };
  return { kind: "set", lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/** Null when the event says where it is: a street address, or coordinates the organizer gave. */
export function eventLocationProblem(e: {
  streetAddress?: string | null;
  trackLat?: number | null;
  trackLng?: number | null;
  trackCoordsManual?: boolean | null;
}): string | null {
  if (e.streetAddress && e.streetAddress.trim()) return null;
  if (e.trackCoordsManual && e.trackLat != null && e.trackLng != null) return null;
  return EVENT_LOCATION_REQUIRED;
}
