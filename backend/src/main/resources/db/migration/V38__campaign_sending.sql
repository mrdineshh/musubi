-- =============================================================================
-- V38: Campaign sending (phase 2)
--
--   email_suppressions - addresses that must never receive campaign email again
--                        (unsubscribed, later also bounced). Keyed by address, so it
--                        outlives contact edits/deletes and covers every campaign.
--   campaign_sends     - one row per (campaign email, contact): the send queue and
--                        the send log. Also carries the per-send unsubscribe token.
--
-- Additive only: no existing table is touched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS email_suppressions (
    email        VARCHAR(255) PRIMARY KEY,
    reason       VARCHAR(20)  NOT NULL CHECK (reason IN ('UNSUBSCRIBED', 'BOUNCED', 'MANUAL')),
    campaign_id  UUID         REFERENCES campaigns(id) ON DELETE SET NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaign_sends (
    id                UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id       UUID         NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    campaign_email_id UUID         NOT NULL REFERENCES campaign_emails(id) ON DELETE CASCADE,
    contact_id        UUID         REFERENCES contacts(id) ON DELETE SET NULL,
    sender_user_id    UUID         NOT NULL REFERENCES users(id),
    to_address        VARCHAR(255) NOT NULL,
    status            VARCHAR(20)  NOT NULL DEFAULT 'QUEUED'
                      CHECK (status IN ('QUEUED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED')),
    error             VARCHAR(500),
    attempts          INT          NOT NULL DEFAULT 0,
    gmail_message_id  VARCHAR(255),
    activity_id       UUID,
    unsubscribe_token VARCHAR(64)  NOT NULL,
    queued_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    claimed_at        TIMESTAMP,
    sent_at           TIMESTAMP,
    CONSTRAINT uq_campaign_send_token UNIQUE (unsubscribe_token),
    CONSTRAINT uq_campaign_send_email_to UNIQUE (campaign_email_id, to_address)
);

CREATE INDEX IF NOT EXISTS idx_campaign_sends_queue    ON campaign_sends (status, queued_at);
CREATE INDEX IF NOT EXISTS idx_campaign_sends_sender   ON campaign_sends (sender_user_id, sent_at) WHERE status = 'SENT';
CREATE INDEX IF NOT EXISTS idx_campaign_sends_campaign ON campaign_sends (campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_sends_contact  ON campaign_sends (contact_id);
