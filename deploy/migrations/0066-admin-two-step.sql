-- Two-step sign-in for super admins (owner, 2026-12-22): a 6-digit code emailed after
-- the password, and computers trusted for 30 days. Used only when ADMIN_TWO_STEP=1.
-- Additive and re-runnable.
CREATE TABLE IF NOT EXISTS admin_sign_in_codes (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_trusted_devices (
  token_hash text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_trusted_devices_user_idx ON admin_trusted_devices (user_id);
