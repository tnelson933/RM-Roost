-- Reads that arrived but weren't counted (no race running, delivered after the
-- finish, unregistered hardware), 2026-12-22 (owner approved: laps must not be
-- lost). They used to be discarded. Organizers see them on the race's card and can
-- add one as a lap at the time it was read. Kept 7 days. New table. Re-runnable.
CREATE TABLE IF NOT EXISTS refused_reads (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  tag text NOT NULL,
  crossing_time timestamptz NOT NULL,
  reason text NOT NULL,
  kind text NOT NULL,
  reader_name text,
  status text NOT NULL DEFAULT 'new',
  moto_id integer,
  handled_by integer,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS refused_reads_club_time_idx ON refused_reads (club_id, crossing_time);
