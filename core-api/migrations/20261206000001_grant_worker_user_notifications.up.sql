-- Migration: 20261206000001_grant_worker_user_notifications.up.sql
-- Description: The event worker (role swiftdrop_worker) inserts in-app notifications
-- (services/messaging InsertInAppNotification). The original table migration granted only
-- swiftdrop_app, so on Kubernetes the insert failed with "permission denied" and no in-app
-- notification was ever stored. Roles are optional so local/dev databases without them still migrate.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'swiftdrop_worker') THEN
        GRANT SELECT, INSERT, UPDATE ON user_notifications TO swiftdrop_worker;
    END IF;
END $$;
