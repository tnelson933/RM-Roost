-- What a volunteer wrote (or said) about a tag their handheld read that no rider
-- in the race has: the number on the bike and a short description, so the organizer
-- can give the tag to the right rider, 2026-12-28. New table. Re-runnable.
CREATE TABLE IF NOT EXISTS tag_notes (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  reader_id integer REFERENCES readers(id) ON DELETE SET NULL,
  reader_name text,
  tag text NOT NULL,
  rider_number text,
  note text,
  scanned_at timestamptz NOT NULL,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS tag_notes_event_reader_tag_idx ON tag_notes (event_id, reader_id, tag);
