import { lazy, Suspense, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ExternalLink, Loader2, MapPin } from "lucide-react";
import { COORDS_HELP, formatCoords, parseCoords } from "@/lib/coords";
import type { PinPlace } from "./TrackPinMap";

// Where the event is: a street address or GPS coordinates, one of them
// required (owner request, 2026-12-17). Coordinates can be typed, pasted
// from a maps app, or picked by dropping a pin on a map.

const TrackPinMap = lazy(() => import("./TrackPinMap"));

export type LocationMode = "address" | "gps";

export function EventLocationFields({ mode, onModeChange, coordsText, onCoordsChange, coordsError, addressFields, place, required = true }: {
  mode: LocationMode;
  onModeChange: (m: LocationMode) => void;
  coordsText: string;
  onCoordsChange: (text: string) => void;
  coordsError?: string | null;
  /** The street address (and ZIP) inputs, shown in address mode. */
  addressFields: ReactNode;
  /** Where to open the map when there's no pin yet. */
  place: PinPlace;
  required?: boolean;
}) {
  const [mapOpen, setMapOpen] = useState(false);
  const coords = parseCoords(coordsText);
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-sm font-medium" id="event-location-mode">
          Track location {required && <span className="text-destructive">*</span>}
        </p>
        <div role="radiogroup" aria-labelledby="event-location-mode" className="inline-flex rounded-full border p-0.5 text-sm font-medium">
          {([["address", "Street address"], ["gps", "GPS coordinates"]] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-testid={`location-mode-${m}`}
              onClick={() => onModeChange(m)}
              className={`rounded-full px-4 py-1.5 transition-colors ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {mode === "address" ? "No street address out there? Use GPS coordinates instead." : "For tracks without a street address. Riders get directions straight to this spot."}
        </p>
      </div>

      {mode === "address" ? addressFields : (
        <div className="space-y-1.5">
          <label htmlFor="event-track-coords" className="text-sm font-medium">GPS coordinates {required && <span className="text-destructive">*</span>}</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              id="event-track-coords"
              value={coordsText}
              onChange={e => onCoordsChange(e.target.value)}
              onBlur={() => { if (coords) onCoordsChange(formatCoords(coords)); }}
              placeholder="39.739236, -104.990251"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={!!coordsError}
              aria-describedby="event-track-coords-help"
              className="font-mono sm:flex-1"
            />
            <Button type="button" variant="outline" onClick={() => setMapOpen(true)} className="shrink-0">
              <MapPin size={14} /> {coords ? "Move the pin" : "Drop a pin on a map"}
            </Button>
          </div>
          {coordsError
            ? <p className="text-sm font-medium text-destructive" role="alert">{coordsError}</p>
            : <p id="event-track-coords-help" className="text-xs text-muted-foreground">{COORDS_HELP}. Don't know them? Drop a pin on the map.</p>}
          {coords && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              Check it on Google Maps <ExternalLink size={11} />
            </a>
          )}
        </div>
      )}

      <Dialog open={mapOpen} onOpenChange={setMapOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-heading uppercase">Drop a pin on the track</DialogTitle>
            <DialogDescription className="sr-only">Pick the track's location on a map to fill in its GPS coordinates.</DialogDescription>
          </DialogHeader>
          {mapOpen && (
            <Suspense fallback={<div className="flex h-[55vh] items-center justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>}>
              <TrackPinMap
                initial={coords}
                place={place}
                onCancel={() => setMapOpen(false)}
                onPick={c => { onCoordsChange(formatCoords(c)); setMapOpen(false); }}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
