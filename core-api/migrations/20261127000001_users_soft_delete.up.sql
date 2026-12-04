-- Migration: 20261127000001_users_soft_delete.up.sql
-- Adds deleted_at timestamp and DELETED status for soft-deleting user accounts.

ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('ACTIVE', 'SUSPENDED', 'DELETED'));

CREATE INDEX IF NOT EXISTS idx_users_not_deleted ON users (status) WHERE deleted_at IS NULL;
