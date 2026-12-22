-- One computer runs each practice, as for races (0063), and a practice keeps its own
-- id across computers: two laptops offline used to give theirs the same number, and
-- one was lost. Time checks: the newest entry wins, not the last computer to sync.
-- Additive and re-runnable.
ALTER TABLE practice_sessions ADD COLUMN IF NOT EXISTS run_by text;
ALTER TABLE practice_sessions ADD COLUMN IF NOT EXISTS run_epoch integer NOT NULL DEFAULT 0;
ALTER TABLE practice_sessions ADD COLUMN IF NOT EXISTS sync_uid text NOT NULL DEFAULT gen_random_uuid()::text;
CREATE UNIQUE INDEX IF NOT EXISTS practice_sessions_club_sync_uid_idx ON practice_sessions (club_id, sync_uid);

-- When each arrival was entered. Existing ones count from when they were first made.
ALTER TABLE enduro_checkpoint_arrivals ADD COLUMN IF NOT EXISTS changed_at timestamptz;
UPDATE enduro_checkpoint_arrivals SET changed_at = created_at AT TIME ZONE 'UTC' WHERE changed_at IS NULL;
ALTER TABLE enduro_checkpoint_arrivals ALTER COLUMN changed_at SET DEFAULT now();
ALTER TABLE enduro_checkpoint_arrivals ALTER COLUMN changed_at SET NOT NULL;

-- Arrivals taken out, so an older entry arriving late doesn't bring one back.
CREATE TABLE IF NOT EXISTS enduro_arrival_removals (
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  time_check_id integer NOT NULL,
  rider_id integer NOT NULL,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (time_check_id, rider_id)
);

-- When the event's time checks, penalties and course readers were last saved.
ALTER TABLE events ADD COLUMN IF NOT EXISTS enduro_setup_saved_at timestamptz;
