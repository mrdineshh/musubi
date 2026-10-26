-- =============================================================================
-- V39: Campaign engagement tracking (phase 3)
--
--   campaign_links    - every link of a campaign email that is tracked. Clicks go through
--                       /api/v1/public/campaign/t/c/{token}/{linkId} and are redirected to the URL
--                       stored here, so the endpoint can never be used as an open redirect.
--   campaign_events   - OPEN / CLICK / REPLY per send.
--   campaign_sends.gmail_thread_id - the CRM conversation of the sent message, to attribute replies.
--
-- Additive only. Bounces are not tracked yet.
-- =============================================================================

ALTER TABLE campaign_sends ADD COLUMN IF NOT EXISTS gmail_thread_id VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_campaign_sends_thread ON campaign_sends (gmail_thread_id) WHERE gmail_thread_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS campaign_links (
    id                UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_email_id UUID        NOT NULL REFERENCES campaign_emails(id) ON DELETE CASCADE,
    url               TEXT        NOT NULL,
    url_hash          VARCHAR(64) NOT NULL,
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_campaign_link UNIQUE (campaign_email_id, url_hash)
);

CREATE TABLE IF NOT EXISTS campaign_events (
    id                UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    send_id           UUID        NOT NULL REFERENCES campaign_sends(id) ON DELETE CASCADE,
    campaign_id       UUID        NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    campaign_email_id UUID        NOT NULL REFERENCES campaign_emails(id) ON DELETE CASCADE,
    type              VARCHAR(10) NOT NULL CHECK (type IN ('OPEN', 'CLICK', 'REPLY')),
    link_id           UUID        REFERENCES campaign_links(id) ON DELETE SET NULL,
    occurred_at       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campaign_events_campaign ON campaign_events (campaign_id, type);
CREATE INDEX IF NOT EXISTS idx_campaign_events_email    ON campaign_events (campaign_email_id, type);
CREATE INDEX IF NOT EXISTS idx_campaign_events_send     ON campaign_events (send_id, type);
-- A send is replied to at most once.
CREATE UNIQUE INDEX IF NOT EXISTS uq_campaign_event_reply ON campaign_events (send_id) WHERE type = 'REPLY';
