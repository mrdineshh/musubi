-- =============================================================================
-- V49: Export to Google Sheets is removed from the application
--
-- The export endpoints and buttons no longer exist, so their permissions would only be assignable switches that do
-- nothing (and would suggest data can still leave the CRM through them). Remove them, and wherever they were granted
-- (roles and individual users).
-- =============================================================================

DELETE FROM user_permissions
WHERE permission_id IN (SELECT id FROM permissions
                        WHERE name IN ('company.export', 'contact.export', 'deal.export', 'report.export'));

DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions
                        WHERE name IN ('company.export', 'contact.export', 'deal.export', 'report.export'));

DELETE FROM permissions WHERE name IN ('company.export', 'contact.export', 'deal.export', 'report.export');
