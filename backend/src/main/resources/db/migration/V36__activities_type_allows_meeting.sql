-- Formerly re-applied on every startup by DatabaseMigrationRunner; now a one-time, idempotent migration.
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_activity_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_activity_type_check
    CHECK (activity_type IN ('NOTE','CALL','EMAIL','TASK','MEETING'));
