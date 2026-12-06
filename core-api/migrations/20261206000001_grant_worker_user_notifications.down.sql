-- Migration: 20261206000001_grant_worker_user_notifications.down.sql
-- Description: Revoke the event worker's access to user_notifications.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swiftdrop_worker') THEN
        REVOKE SELECT, INSERT, UPDATE ON user_notifications FROM swiftdrop_worker;
    END IF;
END $$;
