-- =============================================================================
-- V37: Campaigns (email-first) - phase 1: campaign, audience and email assets
--
--   campaigns         - the initiative: objective, owner, dates, status
--   campaign_contacts - the audience (contacts taking part in the campaign)
--   campaign_emails   - email assets belonging to a campaign
--
-- The journey, send log and engagement events arrive in later migrations.
-- Additive only: no existing table is touched. Permissions are seeded below.
-- =============================================================================

CREATE TABLE IF NOT EXISTS campaigns (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name         VARCHAR(200) NOT NULL,
    description  TEXT,
    goal         VARCHAR(500),
    status       VARCHAR(20)  NOT NULL DEFAULT 'DRAFT'
                 CHECK (status IN ('DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED')),
    owner_id     UUID         NOT NULL REFERENCES users(id),
    start_date   DATE,
    end_date     DATE,
    created_by   UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT campaigns_dates_check CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_status_created ON campaigns (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaigns_owner          ON campaigns (owner_id);

CREATE TABLE IF NOT EXISTS campaign_contacts (
    id           UUID      PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id  UUID      NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    contact_id   UUID      NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
    added_by     UUID      REFERENCES users(id) ON DELETE SET NULL,
    added_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_campaign_contact UNIQUE (campaign_id, contact_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_contacts_contact ON campaign_contacts (contact_id);

CREATE TABLE IF NOT EXISTS campaign_emails (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id     UUID         NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    name            VARCHAR(200) NOT NULL,
    subject         VARCHAR(500) NOT NULL,
    sender_user_id  UUID         REFERENCES users(id) ON DELETE SET NULL,
    body_html       TEXT         NOT NULL DEFAULT '',
    position        INT          NOT NULL DEFAULT 0,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campaign_emails_campaign ON campaign_emails (campaign_id, position);

-- ─── Permissions ─────────────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'campaign.view',   'View campaigns',                                   'CAMPAIGN'),
    (uuid_generate_v4(), 'campaign.create', 'Create campaigns',                                 'CAMPAIGN'),
    (uuid_generate_v4(), 'campaign.edit',   'Edit own campaigns, audience and emails',          'CAMPAIGN'),
    (uuid_generate_v4(), 'campaign.delete', 'Delete own campaigns',                             'CAMPAIGN'),
    (uuid_generate_v4(), 'campaign.manage', 'Edit, delete and run campaigns owned by others',   'CAMPAIGN')
ON CONFLICT (name) DO NOTHING;

-- SUPER_ADMIN (…0), ADMIN (…1) and SALES_MANAGER (…4): everything.
-- USER (…2), VIEWER (…3) and SALES_REPRESENTATIVE (…5): view only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name LIKE 'campaign.%'
WHERE r.id IN ('00000000-0000-0000-0000-000000000000',
               '00000000-0000-0000-0000-000000000001',
               '00000000-0000-0000-0000-000000000004')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'campaign.view'
WHERE r.id IN ('00000000-0000-0000-0000-000000000002',
               '00000000-0000-0000-0000-000000000003',
               '00000000-0000-0000-0000-000000000005')
ON CONFLICT DO NOTHING;
