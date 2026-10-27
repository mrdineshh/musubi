-- =============================================================================
-- V43: Campaign audience from an uploaded list, and exporting campaign analytics
--
--   campaign_contacts       - a member is now either a CRM contact (contact_id) or a person from an uploaded list
--                             (email, first_name, last_name). Uploaded people are not CRM contacts.
--   campaign_sends          - keeps the name the email was written to, which for an uploaded person is the only place
--                             the name lives once they are removed from the audience
--   campaign_step_entries   - keyed by the audience member instead of the contact, so uploaded people can be counted
--   campaign.export         - export an email's analytics to Google Sheets
--
-- Existing rows are untouched in meaning: every current member keeps its contact.
-- =============================================================================

ALTER TABLE campaign_contacts ALTER COLUMN contact_id DROP NOT NULL;

ALTER TABLE campaign_contacts
    ADD COLUMN IF NOT EXISTS email        VARCHAR(255),
    ADD COLUMN IF NOT EXISTS first_name   VARCHAR(200),
    ADD COLUMN IF NOT EXISTS last_name    VARCHAR(200);

ALTER TABLE campaign_contacts DROP CONSTRAINT IF EXISTS campaign_contacts_member_check;
ALTER TABLE campaign_contacts
    ADD CONSTRAINT campaign_contacts_member_check CHECK (contact_id IS NOT NULL OR email IS NOT NULL);

-- One uploaded person per address per campaign (CRM contacts are already unique per campaign).
CREATE UNIQUE INDEX IF NOT EXISTS uq_campaign_contacts_imported_email
    ON campaign_contacts (campaign_id, email) WHERE contact_id IS NULL;

ALTER TABLE campaign_sends
    ADD COLUMN IF NOT EXISTS recipient_imported   BOOLEAN      NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS recipient_first_name VARCHAR(200),
    ADD COLUMN IF NOT EXISTS recipient_last_name  VARCHAR(200);

-- Step entries: from contact to audience member.
ALTER TABLE campaign_step_entries ADD COLUMN IF NOT EXISTS member_id UUID;

UPDATE campaign_step_entries e
SET member_id = cc.id
FROM campaign_contacts cc
WHERE cc.campaign_id = e.campaign_id AND cc.contact_id = e.contact_id AND e.member_id IS NULL;

-- Entries of people no longer in the audience keep counting in the funnel under a fresh id.
UPDATE campaign_step_entries SET member_id = uuid_generate_v4() WHERE member_id IS NULL;

ALTER TABLE campaign_step_entries ALTER COLUMN member_id SET NOT NULL;
ALTER TABLE campaign_step_entries DROP CONSTRAINT IF EXISTS uq_campaign_step_entry;
ALTER TABLE campaign_step_entries DROP COLUMN IF EXISTS contact_id;
ALTER TABLE campaign_step_entries
    ADD CONSTRAINT uq_campaign_step_entry UNIQUE (campaign_id, member_id, step_index);

-- ─── Permission ──────────────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'campaign.export', 'Export campaign analytics to Google Sheets', 'CAMPAIGN')
ON CONFLICT (name) DO NOTHING;

-- Same roles that can run campaigns: SUPER_ADMIN (…0), ADMIN (…1), SALES_MANAGER (…4).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'campaign.export'
WHERE r.id IN ('00000000-0000-0000-0000-000000000000',
               '00000000-0000-0000-0000-000000000001',
               '00000000-0000-0000-0000-000000000004')
ON CONFLICT DO NOTHING;
