-- Handheld scans at an enduro test's start or finish that arrive before their
-- partner (the other handheld had no service) wait here until it does, 2026-12-28.
-- event_id and reader_id are set only on those rows. Additive. Re-runnable.
ALTER TABLE refused_reads ADD COLUMN IF NOT EXISTS event_id integer;
ALTER TABLE refused_reads ADD COLUMN IF NOT EXISTS reader_id integer;
