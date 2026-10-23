-- V33: calendar_sync_jobs.trigger_type check constraint did not allow every value the code uses
-- (INCREMENTAL, SCHEDULED), so scheduled reconciliation and the manual incremental sync failed when recording
-- their job row.

ALTER TABLE calendar_sync_jobs DROP CONSTRAINT IF EXISTS calendar_sync_jobs_trigger_type_check;

ALTER TABLE calendar_sync_jobs ADD CONSTRAINT calendar_sync_jobs_trigger_type_check
    CHECK (trigger_type IN ('WEBHOOK','MANUAL','INITIAL_SYNC','INCREMENTAL','RECONNECT','RECOVERY','SCHEDULED'));
