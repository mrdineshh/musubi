-- =============================================================================
-- V44: Mark emails that were sent by a campaign
--
-- A campaign email to a CRM contact is logged as an ordinary EMAIL activity so it shows on the contact's timeline.
-- Without a marker, bulk campaign sends were counted as one-to-one emails in the dashboard and the email reports.
--
--   activities.campaign_id - the campaign that sent this email; NULL for everything else.
--                            Deliberately not a foreign key: deleting a campaign must not turn its old emails back
--                            into ordinary ones.
--
-- Existing campaign emails are marked from campaign_sends.
-- =============================================================================

ALTER TABLE activities ADD COLUMN IF NOT EXISTS campaign_id UUID;

CREATE INDEX IF NOT EXISTS idx_activities_campaign ON activities (campaign_id) WHERE campaign_id IS NOT NULL;

UPDATE activities a
   SET campaign_id = cs.campaign_id
  FROM campaign_sends cs
 WHERE cs.activity_id = a.id
   AND a.campaign_id IS NULL;
