-- ─────────────────────────────────────────────────────────────────────────────
-- V9 Seed: Complete Action-Based Permissions Catalog
-- ─────────────────────────────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    -- Companies
    (uuid_generate_v4(), 'company.view',               'View company records',                  'COMPANY'),
    (uuid_generate_v4(), 'company.create',             'Create company records',                'COMPANY'),
    (uuid_generate_v4(), 'company.edit',               'Edit company records',                  'COMPANY'),
    (uuid_generate_v4(), 'company.delete',             'Delete company records',                'COMPANY'),
    (uuid_generate_v4(), 'company.export',             'Export company records to CSV/Sheets',  'COMPANY'),

    -- Contacts
    (uuid_generate_v4(), 'contact.view',               'View contact records',                  'CONTACT'),
    (uuid_generate_v4(), 'contact.create',             'Create contact records',                'CONTACT'),
    (uuid_generate_v4(), 'contact.edit',               'Edit contact records',                  'CONTACT'),
    (uuid_generate_v4(), 'contact.delete',             'Delete contact records',                'CONTACT'),
    (uuid_generate_v4(), 'contact.export',             'Export contact records to CSV/Sheets',  'CONTACT'),

    -- Deals
    (uuid_generate_v4(), 'deal.view',                  'View deal records',                     'DEAL'),
    (uuid_generate_v4(), 'deal.create',                'Create deal records',                   'DEAL'),
    (uuid_generate_v4(), 'deal.edit',                  'Edit deal records',                     'DEAL'),
    (uuid_generate_v4(), 'deal.delete',                'Delete deal records',                   'DEAL'),
    (uuid_generate_v4(), 'deal.export',                'Export deal records to CSV/Sheets',     'DEAL'),

    -- Activities
    (uuid_generate_v4(), 'activity.view',              'View activity timeline and details',    'ACTIVITY'),
    (uuid_generate_v4(), 'activity.create',            'Create activities, notes, and tasks',   'ACTIVITY'),
    (uuid_generate_v4(), 'activity.edit',              'Edit activity records',                 'ACTIVITY'),
    (uuid_generate_v4(), 'activity.delete',            'Delete activity records',               'ACTIVITY'),

    -- Users
    (uuid_generate_v4(), 'user.view',                  'View user profiles and list',           'ADMIN'),
    (uuid_generate_v4(), 'user.edit',                  'Edit user details',                     'ADMIN'),
    (uuid_generate_v4(), 'user.manage_roles',          'Assign roles to users',                 'ADMIN'),
    (uuid_generate_v4(), 'user.manage_permissions',    'Configure user permission overrides',   'ADMIN'),

    -- Reports
    (uuid_generate_v4(), 'report.create',              'Create new custom reports',             'REPORT'),
    (uuid_generate_v4(), 'report.edit',                'Edit existing reports',                 'REPORT'),
    (uuid_generate_v4(), 'report.delete',              'Delete reports',                        'REPORT'),
    (uuid_generate_v4(), 'report.view_all_records',    'View report metrics across all records','REPORT'),

    -- Dashboards
    (uuid_generate_v4(), 'dashboard.create',           'Create new custom dashboards',          'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.edit',             'Edit dashboards',                       'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.delete',           'Delete dashboards',                     'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.view_all_records', 'View dashboard metrics across all data','DASHBOARD'),

    -- Administration
    (uuid_generate_v4(), 'audit.view',                 'View administrative audit logs',        'ADMIN'),
    (uuid_generate_v4(), 'settings.manage',            'Manage system settings',                'ADMIN')
ON CONFLICT (name) DO NOTHING;

-- ADMIN role gets all newly added permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM permissions
ON CONFLICT DO NOTHING;

-- USER role standard CRM permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000002', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit', 'company.export',
    'contact.view', 'contact.create', 'contact.edit', 'contact.export',
    'deal.view', 'deal.create', 'deal.edit', 'deal.export',
    'activity.view', 'activity.create', 'activity.edit',
    'report.view', 'report.export', 'dashboard.view'
)
ON CONFLICT DO NOTHING;

-- VIEWER role read-only permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000003', id FROM permissions
WHERE name IN (
    'company.view', 'contact.view', 'deal.view', 'activity.view',
    'report.view', 'dashboard.view'
)
ON CONFLICT DO NOTHING;
