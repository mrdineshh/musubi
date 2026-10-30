-- =============================================================================
-- V46: Files attached to a campaign email
--
-- Every send of the email carries its files. The bytes live in this table (a campaign email is attached a handful of
-- files, each capped by the application), and lists read only the columns before `data`, so showing an email never
-- loads a file. Deleting the email or the campaign removes its files.
--
-- Additive only.
-- =============================================================================

CREATE TABLE IF NOT EXISTS campaign_email_attachments (
    id                 UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_email_id  UUID         NOT NULL REFERENCES campaign_emails(id) ON DELETE CASCADE,
    file_name          VARCHAR(255) NOT NULL,
    content_type       VARCHAR(150) NOT NULL,
    size_bytes         BIGINT       NOT NULL CHECK (size_bytes > 0),
    data               BYTEA        NOT NULL,
    created_by         UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campaign_email_attachments_email
    ON campaign_email_attachments (campaign_email_id, created_at);
