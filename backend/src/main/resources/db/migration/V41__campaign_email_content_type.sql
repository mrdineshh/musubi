-- =============================================================================
-- V41: Campaign emails can be a ready-made HTML design
--
--   campaign_emails.content_type - RICH_TEXT: written in the editor (default, as before)
--                                  HTML:      a complete HTML email pasted or uploaded from a design tool,
--                                             stored and sent as designed
--
-- Additive only: every existing email stays RICH_TEXT.
-- =============================================================================

ALTER TABLE campaign_emails
    ADD COLUMN IF NOT EXISTS content_type VARCHAR(10) NOT NULL DEFAULT 'RICH_TEXT'
        CHECK (content_type IN ('RICH_TEXT', 'HTML'));
