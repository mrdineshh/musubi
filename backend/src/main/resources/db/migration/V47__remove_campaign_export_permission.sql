-- =============================================================================
-- V47: Campaign analytics are no longer exported
--
-- The Export to Sheets of a campaign email (V43) is replaced by creating a new campaign from the people of a group,
-- so the list stays inside the CRM. Its permission would only be an assignable switch that does nothing: remove it,
-- and wherever it was granted.
-- =============================================================================

DELETE FROM user_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE name = 'campaign.export');

DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE name = 'campaign.export');

DELETE FROM permissions WHERE name = 'campaign.export';
