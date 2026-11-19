-- =============================================================================
-- V75: Mark the drafts the system makes
--
-- A deal gets its draft contract the moment it is created. auto_created marks those drafts so the contracts list can show
-- and filter them ("Auto-created"); a contract started by hand is false.
-- =============================================================================

ALTER TABLE contracts ADD COLUMN IF NOT EXISTS auto_created BOOLEAN NOT NULL DEFAULT FALSE;
