-- ============================================================================
-- 013_auth_hardening_and_account_lifecycle.sql
-- Phase 1 Foundation: Auth hardening & independent login account lifecycle
-- Strictly additive & non-destructive to existing users, roles, and sessions.
-- ============================================================================

-- 1. Widen employee_id safely and allow 3+ digit suffixes (e.g. CHN-TECH-001, CHN-TECH-1000)
ALTER TABLE users
  ALTER COLUMN employee_id TYPE VARCHAR(30);

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS employee_id_format;

ALTER TABLE users
  ADD CONSTRAINT employee_id_format
  CHECK (employee_id ~ '^CHN-[A-Z]+-[0-9]{3,}$');

-- 2. Add independent login account status & security lifecycle columns
-- NOTE: 'suspended' = administrative account suspension; 'locked' = security lockout only.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS username VARCHAR(100),
  ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_account_status_check;

ALTER TABLE users
  ADD CONSTRAINT users_account_status_check
  CHECK (account_status IN ('active', 'disabled', 'suspended', 'locked'));

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_failed_login_attempts_check;

ALTER TABLE users
  ADD CONSTRAINT users_failed_login_attempts_check
  CHECK (failed_login_attempts >= 0);

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_token_version_check;

ALTER TABLE users
  ADD CONSTRAINT users_token_version_check
  CHECK (token_version >= 1);

-- 3. Case-insensitive unique username index when username is populated
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique
  ON users (LOWER(username))
  WHERE username IS NOT NULL AND TRIM(username) <> '' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_account_status
  ON users (account_status)
  WHERE deleted_at IS NULL;

-- 4. Backfill account_status from legacy users.status
-- Administrative 'suspended' stays 'suspended' (never mapped to security 'locked').
-- Legacy 'inactive' maps to 'disabled'.
UPDATE users
SET account_status = CASE
  WHEN LOWER(TRIM(status)) = 'inactive' THEN 'disabled'
  WHEN LOWER(TRIM(status)) = 'suspended' THEN 'suspended'
  ELSE 'active'
END;
