-- ─────────────────────────────────────────────────────────────────────────────
-- V27: Add tracking_started_at to google_calendar_integration_state
--
-- Goals:
--   1. Permanently track the first connection timestamp for calendar tracking boundary.
--   2. Backfill existing records from connected_at.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE google_calendar_integration_state
    ADD COLUMN IF NOT EXISTS tracking_started_at TIMESTAMPTZ;

UPDATE google_calendar_integration_state
    SET tracking_started_at = connected_at
    WHERE tracking_started_at IS NULL AND connected_at IS NOT NULL;

UPDATE google_calendar_integration_state
    SET tracking_started_at = NOW()
    WHERE tracking_started_at IS NULL;
