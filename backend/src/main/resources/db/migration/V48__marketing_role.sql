-- =============================================================================
-- V48: Marketing role; campaigns are for Marketing (and admins) only
--
-- MARKETING works on companies, contacts and campaigns. It sees every company and contact (the application gives it
-- unrestricted visibility, whatever a stored visibility row says), has no access to deals, and cannot send email from
-- a contact or company page (no activity.create): its email goes out through campaigns.
--
-- Campaigns were open to SALES_MANAGER (everything) and to VIEWER / SALES_REPRESENTATIVE (view). They no longer are:
-- only SUPER_ADMIN, ADMIN and MARKETING keep campaign.*. Individual per-user grants are left as they are.
-- =============================================================================

INSERT INTO roles (id, name, description)
VALUES ('00000000-0000-0000-0000-000000000006', 'MARKETING',
        'Runs campaigns and works on companies and contacts. Sees all companies and contacts; no access to deals; sends email only through campaigns.')
ON CONFLICT (id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000006', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit', 'company.delete', 'company.export',
    'contact.view', 'contact.create', 'contact.edit', 'contact.delete', 'contact.export',
    'campaign.view', 'campaign.create', 'campaign.edit', 'campaign.delete', 'campaign.manage',
    'activity.view', 'email.thread.view',
    'dashboard.view',
    'report.view', 'report.create', 'report.export',
    'view.manage'
)
ON CONFLICT DO NOTHING;

DELETE FROM role_permissions
WHERE role_id IN ('00000000-0000-0000-0000-000000000003',   -- VIEWER
                  '00000000-0000-0000-0000-000000000004',   -- SALES_MANAGER
                  '00000000-0000-0000-0000-000000000005')   -- SALES_REPRESENTATIVE
  AND permission_id IN (SELECT id FROM permissions WHERE name LIKE 'campaign.%');
