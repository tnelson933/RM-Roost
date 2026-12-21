-- Event location by address or GPS, 2026-12-17 (owner request). Organizers can
-- now type the track's coordinates or drop a pin on a map. This marks those
-- coordinates as theirs, so the address lookup never replaces them and turning
-- Quick Check-In off doesn't clear them. Existing coordinates were all looked
-- up from the address, so they stay false. Adds one column; re-runnable.
ALTER TABLE events ADD COLUMN IF NOT EXISTS track_coords_manual boolean NOT NULL DEFAULT false;
