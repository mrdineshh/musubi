-- =============================================================================
-- V85: unsubscribe links that keep working after their campaign is deleted.
--
-- The unsubscribe link in a campaign email carries the send's token. campaign_sends rows are removed with their
-- campaign or campaign email (ON DELETE CASCADE), so until now deleting a campaign made every link it had sent answer
-- "Link not found", also the one-click List-Unsubscribe that Gmail uses. This table keeps what the link needs (the
-- address, and the campaign for the record) and is not removed with the campaign: campaign_id becomes NULL and the
-- name stays for the note on the contact.
--
-- Filled by a trigger on every new campaign send (so every way of queueing a send is covered), and from the existing
-- sends below. Additive only: one new table, one function, one trigger.
-- =============================================================================

CREATE TABLE IF NOT EXISTS campaign_unsubscribe_links (
    token          VARCHAR(64)  PRIMARY KEY,
    to_address     VARCHAR(255) NOT NULL,
    campaign_id    UUID         REFERENCES campaigns(id) ON DELETE SET NULL,
    campaign_name  VARCHAR(200),
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_campaign_unsubscribe_links_campaign ON campaign_unsubscribe_links (campaign_id);

CREATE OR REPLACE FUNCTION keep_campaign_unsubscribe_link() RETURNS trigger AS $$
BEGIN
    INSERT INTO campaign_unsubscribe_links (token, to_address, campaign_id, campaign_name, created_at)
    SELECT NEW.unsubscribe_token, NEW.to_address, NEW.campaign_id, c.name, NEW.queued_at
      FROM campaigns c
     WHERE c.id = NEW.campaign_id
    ON CONFLICT (token) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_keep_campaign_unsubscribe_link ON campaign_sends;
CREATE TRIGGER trg_keep_campaign_unsubscribe_link
    AFTER INSERT ON campaign_sends
    FOR EACH ROW EXECUTE FUNCTION keep_campaign_unsubscribe_link();

INSERT INTO campaign_unsubscribe_links (token, to_address, campaign_id, campaign_name, created_at)
SELECT s.unsubscribe_token, s.to_address, s.campaign_id, c.name, s.queued_at
  FROM campaign_sends s
  JOIN campaigns c ON c.id = s.campaign_id
ON CONFLICT (token) DO NOTHING;
