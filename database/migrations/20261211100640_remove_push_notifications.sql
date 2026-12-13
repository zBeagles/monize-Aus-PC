-- Remove the Web Push / UnifiedPush transport.
--
-- monizeAUD runs only as the Windows desktop app, which raises native Windows
-- notifications from the bell's unread rows (notification_preferences.desktop,
-- desktop_notification_config). The browser push service, the UnifiedPush
-- distributor path and the instance VAPID identity are gone, so their tables
-- and the two per-category channel flags go with them.
--
-- contract-after: 2.0.2
-- 2.0.2 is the first release whose code neither reads nor writes
-- notification_preferences.push / .unifiedpush or any push_* table. The app is
-- a single local install updated in place, so no previous release serves
-- requests against this schema.
--
-- Every statement is a no-op when re-applied. The tables go first (their
-- policy, indexes and constraints go with them), then the two columns.
DROP TABLE IF EXISTS push_subscriptions;
DROP TABLE IF EXISTS push_chart_artifacts;
DROP TABLE IF EXISTS push_instance_config;

ALTER TABLE notification_preferences DROP COLUMN IF EXISTS push;
ALTER TABLE notification_preferences DROP COLUMN IF EXISTS unifiedpush;
