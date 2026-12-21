-- Finger-signed waivers in the rider app, 2026-12-16 (owner request). The drawn
-- signature is kept with the signature record as numbers (pad size and strokes),
-- and shown on the organizer's signed copy. Null when the name was only typed
-- (the website, older apps, desktop check-in).
-- Adds one nullable column; nothing is backfilled. Re-runnable.
ALTER TABLE liability_waiver_signatures ADD COLUMN IF NOT EXISTS signature_drawing jsonb;
