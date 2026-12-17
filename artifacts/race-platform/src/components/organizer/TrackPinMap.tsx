import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { formatCoords, type Coords } from "@/lib/coords";

// The map behind "Drop a pin on a map" (loaded only when opened). Tap or click
// the track to drop the pin, drag it to fine-tune, then Use this spot.
// Satellite helps find a track in the woods (with road, city and state names
// drawn over it); Map is the plain street map.

export interface PinPlace { streetAddress?: string; location?: string; state?: string; zip?: string }

const STREETS = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
  maxZoom: 19,
};
const SATELLITE = {
  url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
  maxZoom: 19,
};
/** Drawn over the satellite photo: roads with their names, then state, city and place names. */
const SATELLITE_LABELS = [
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
];
/** The lower 48, when there's nothing better to start from. */
const US_CENTER: L.LatLngTuple = [39.5, -98.35];

// A brand-red pin drawn in CSS (Leaflet's default pin images don't survive bundling).
const PIN = L.divIcon({
  className: "",
  html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:#B30000;border:3px solid #fff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.45)"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

async function lookUp(place: PinPlace): Promise<{ at: Coords; exact: boolean } | null> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(place)) if (v && v.trim()) q.set(k, v.trim());
  if ([...q.keys()].length === 0) return null;
  try {
    const r = await fetch(`/api/events-place-lookup?${q}`, { credentials: "include" });
    if (!r.ok) return null;
    const c = (await r.json()) as Coords;
    return { at: c, exact: !!place.streetAddress?.trim() };
  } catch {
    return null;
  }
}

export default function TrackPinMap({ initial, place, onPick, onCancel }: {
  initial: Coords | null;
  place: PinPlace;
  onPick: (c: Coords) => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layers = useRef<{ streets: L.Layer; satellite: L.Layer } | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const [pin, setPin] = useState<Coords | null>(initial);
  const [view, setView] = useState<"satellite" | "streets">("satellite");
  const [finding, setFinding] = useState(!initial);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const map = L.map(box.current, { zoomControl: true, attributionControl: true }).setView(initial ? [initial.lat, initial.lng] : US_CENTER, initial ? 16 : 4);
    const streets = L.tileLayer(STREETS.url, { attribution: STREETS.attribution, maxZoom: STREETS.maxZoom });
    const satellite = L.layerGroup([
      L.tileLayer(SATELLITE.url, { attribution: SATELLITE.attribution, maxZoom: SATELLITE.maxZoom }),
      ...SATELLITE_LABELS.map(url => L.tileLayer(url, { maxZoom: SATELLITE.maxZoom })),
    ]);
    satellite.addTo(map);
    layers.current = { streets, satellite };
    mapRef.current = map;

    const place = (c: Coords) => {
      setPin(c);
      if (marker.current) marker.current.setLatLng([c.lat, c.lng]);
      else {
        marker.current = L.marker([c.lat, c.lng], { icon: PIN, draggable: true, keyboard: true, title: "Track location" }).addTo(map);
        marker.current.on("dragend", () => {
          const p = marker.current!.getLatLng().wrap();
          setPin({ lat: p.lat, lng: p.lng });
        });
      }
    };
    if (initial) place(initial);
    map.on("click", (e: L.LeafletMouseEvent) => {
      const p = e.latlng.wrap();
      place({ lat: p.lat, lng: p.lng });
    });
    // The dialog is still opening: measure again once it has its size.
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => { clearTimeout(t); map.remove(); mapRef.current = null; marker.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No pin yet: open on the address, else the city.
  useEffect(() => {
    if (initial) return;
    let live = true;
    void lookUp(place).then(found => {
      if (!live) return;
      setFinding(false);
      if (found && mapRef.current) mapRef.current.setView([found.at.lat, found.at.lng], found.exact ? 16 : 13);
      else setNote("Zoom and drag the map to the track.");
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchView = (next: "satellite" | "streets") => {
    const map = mapRef.current, l = layers.current;
    if (!map || !l || next === view) return;
    map.removeLayer(view === "satellite" ? l.satellite : l.streets);
    (next === "satellite" ? l.satellite : l.streets).addTo(map);
    setView(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Tap the track's entrance or pits to drop the pin. Drag the pin to move it.</p>
        <div role="group" aria-label="Map style" className="inline-flex rounded-full border p-0.5 text-xs font-medium">
          {(["satellite", "streets"] as const).map(v => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => switchView(v)}
              className={`rounded-full px-3 py-1 transition-colors ${view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {v === "satellite" ? "Satellite" : "Map"}
            </button>
          ))}
        </div>
      </div>
      <div className="relative">
        <div ref={box} className="h-[55vh] min-h-[280px] w-full rounded-md border z-0" data-testid="track-pin-map" />
        {finding && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/40 pointer-events-none">
            <Loader2 className="animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      <p className="text-sm min-h-5" aria-live="polite">
        {pin ? <>Pin at <span className="font-mono">{formatCoords(pin)}</span></> : <span className="text-muted-foreground">{note ?? "No pin yet."}</span>}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="button" disabled={!pin} onClick={() => pin && onPick({ lat: Number(pin.lat.toFixed(6)), lng: Number(pin.lng.toFixed(6)) })}>Use this spot</Button>
      </div>
    </div>
  );
}
