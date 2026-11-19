-- =============================================================================
-- V76: A product is renewed only when someone chose it
--
-- Each product line now says whether it is considered for renewal (renewal_enabled). Lines that already have a renewal date
-- keep renewing; lines without one (One-Time products) do not.
-- =============================================================================

ALTER TABLE contract_line_items ADD COLUMN IF NOT EXISTS renewal_enabled BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE contract_line_items SET renewal_enabled = TRUE WHERE renewal_date IS NOT NULL;
