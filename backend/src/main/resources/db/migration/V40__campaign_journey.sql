-- =============================================================================
-- V40: Campaign journeys (phase 4)
--
--   campaigns.journey           - the journey definition (steps, branches, stop-on-reply) as JSONB
--   campaign_contacts.*         - where each contact is in the journey and when it is next due
--   campaign_sender_approvals   - each sender approves, once per campaign, that the journey sends from their Gmail
--   campaign_step_entries       - which contacts reached which step (the funnel in analytics)
--
-- Additive only.
-- =============================================================================

ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS journey JSONB;

ALTER TABLE campaign_contacts
    ADD COLUMN IF NOT EXISTS journey_status VARCHAR(12) NOT NULL DEFAULT 'PENDING'
        CHECK (journey_status IN ('PENDING', 'ACTIVE', 'COMPLETED', 'EXITED')),
    ADD COLUMN IF NOT EXISTS current_step   INT         NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS next_run_at    TIMESTAMP,
    ADD COLUMN IF NOT EXISTS last_send_id   UUID        REFERENCES campaign_sends(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS exit_reason    VARCHAR(40);

CREATE INDEX IF NOT EXISTS idx_campaign_contacts_due ON campaign_contacts (next_run_at) WHERE journey_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS campaign_sender_approvals (
    id          UUID      PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID      NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    user_id     UUID      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    approved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_campaign_sender_approval UNIQUE (campaign_id, user_id)
);

CREATE TABLE IF NOT EXISTS campaign_step_entries (
    id          UUID      PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID      NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    contact_id  UUID      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    step_index  INT       NOT NULL,
    entered_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_campaign_step_entry UNIQUE (campaign_id, contact_id, step_index)
);

CREATE INDEX IF NOT EXISTS idx_campaign_step_entries_campaign ON campaign_step_entries (campaign_id, step_index);
