-- Store credits (Race Gas), 2026-12-22 (owner approved: ask before sharing rider
-- details, a parent decides for under-18s; no double credits; count store visits).
-- Additive and re-runnable. Matches lib/db/src/schema/{riders,race_gas_credits,store_credit}.ts.

-- 'yes' | 'no'; null = never asked. Only 'yes' riders' details go to the store.
ALTER TABLE riders ADD COLUMN IF NOT EXISTS store_credit_consent text;

-- Every answer, kept as proof: who gave it, where, and which wording they saw.
CREATE TABLE IF NOT EXISTS store_credit_consents (
  id serial PRIMARY KEY,
  rider_id integer NOT NULL REFERENCES riders(id) ON DELETE CASCADE,
  choice text NOT NULL,
  given_as text NOT NULL,
  source text NOT NULL,
  rider_account_id integer,
  wording text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_credit_consents_rider_idx ON store_credit_consents (rider_id);

-- Off until an RM Roost admin turns it on: riders see nothing about credits before then.
ALTER TABLE race_gas_settings ADD COLUMN IF NOT EXISTS show_to_riders boolean NOT NULL DEFAULT false;
-- When the rider was emailed that the credit was added (once).
ALTER TABLE race_gas_credits ADD COLUMN IF NOT EXISTS notified_at timestamptz;

-- Visits to the store from RM Roost: a count per day and place, never who.
CREATE TABLE IF NOT EXISTS store_visits (
  day date NOT NULL,
  source text NOT NULL,
  visits integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, source)
);

-- Credits not yet with the store wait for the rider's OK.
UPDATE race_gas_credits c SET status = 'needs_consent', missing_fields = '{}', updated_at = now()
FROM riders r
WHERE r.id = c.rider_id AND r.store_credit_consent IS DISTINCT FROM 'yes' AND c.status IN ('ready', 'failed', 'missing_info');
