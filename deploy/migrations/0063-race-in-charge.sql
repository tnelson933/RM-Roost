-- One computer is in charge of each race (owner, 2026-12-22). run_by = the desktop
-- running it (null = the website, or nobody yet); run_epoch goes up each time
-- someone takes charge, 0 = a race from before this. See race-day-engine raceCharge.ts.
-- Additive and re-runnable.
ALTER TABLE motos ADD COLUMN IF NOT EXISTS run_by text;
ALTER TABLE motos ADD COLUMN IF NOT EXISTS run_epoch integer NOT NULL DEFAULT 0;

-- The club's desktop computers, so a race can say where it's being run.
CREATE TABLE IF NOT EXISTS club_computers (
  id text NOT NULL,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  name text NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, id)
);
