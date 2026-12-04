DROP INDEX IF EXISTS idx_users_not_deleted;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('ACTIVE', 'SUSPENDED'));
ALTER TABLE users DROP COLUMN IF EXISTS deleted_at;
