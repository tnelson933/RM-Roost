-- A permanent ID for every recorded crossing, 2026-12-22 (owner approved: laps
-- must not be lost). Laps used to be matched between the desktop and the website
-- by lap number, which changes when a delayed read arrives, so one crossing could
-- overwrite another. The ID is made where the crossing is recorded and never
-- changes. Existing rows stay null (matched by time, as they have no ID on the
-- desktop either). Adds one column and one index; nothing is rewritten. Re-runnable.
ALTER TABLE lap_crossings ADD COLUMN IF NOT EXISTS sync_uid text;
ALTER TABLE lap_crossings ALTER COLUMN sync_uid SET DEFAULT (gen_random_uuid())::text;
CREATE UNIQUE INDEX IF NOT EXISTS lap_crossings_moto_sync_uid_idx ON lap_crossings (moto_id, sync_uid);
