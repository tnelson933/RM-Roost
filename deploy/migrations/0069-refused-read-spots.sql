-- Where a handheld was when it made a scan that is waiting for its partner
-- ("test:12:start,test:12:finish"), so moving the handheld to another test doesn't
-- take the scan along, 2026-12-28. Additive. Re-runnable.
ALTER TABLE refused_reads ADD COLUMN IF NOT EXISTS spots text;
