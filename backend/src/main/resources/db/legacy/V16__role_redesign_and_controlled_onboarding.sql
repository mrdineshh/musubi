-- -----------------------------------------------------------------------------
-- V16: Role Redesign, Permission Seeding, and Controlled User Onboarding
--
-- Changes:
--   1. Make firebase_uid nullable to allow administrators to pre-create users
--      before those users sign in with Google OAuth.
--   2. Upsert new 5-role structure: SUPER_ADMIN, ADMIN, SALES_MANAGER,
--      SALES_REPRESENTATIVE, VIEWER.
--   3. Remove the legacy USER role (after migrating all users).
--   4. Seed any new permission entries not yet in the catalog.
--   5. Assign exact role-permission mappings per the approved specification.
--   6. Migrate existing users:
--        - Bootstrap admin emails -> SUPER_ADMIN
--        - Former USER role users -> SALES_REPRESENTATIVE
--        - VIEWER stays VIEWER
--        - Former ADMIN role stays ADMIN
-- -----------------------------------------------------------------------------

-- --- 1. Make firebase_uid nullable -------------------------------------------
-- Required for pre-created users who have not yet signed in via Google OAuth.
ALTER TABLE users ALTER COLUMN firebase_uid DROP NOT NULL;

-- --- 2. Upsert New Roles (fixed UUIDs for predictable seeding) ---------------
INSERT INTO roles (id, name, description)
VALUES
    ('00000000-0000-0000-0000-000000000000', 'SUPER_ADMIN',
        'Platform Administrator with complete system access, all permissions, Admin account management, role/permission management, and system settings.'),
    ('00000000-0000-0000-0000-000000000001', 'ADMIN',
        'CRM Administrator — manages operational users (SALES_MANAGER, SALES_REPRESENTATIVE, VIEWER), CRM records, and custom properties. Cannot manage Super Admins or global role/permission schemas.'),
    ('00000000-0000-0000-0000-000000000003', 'VIEWER',
        'Read-only access to all CRM records, dashboards, and reports. No create, edit, delete, export, or ownership assignment rights.'),
    ('00000000-0000-0000-0000-000000000004', 'SALES_MANAGER',
        'Manages sales operations — can create/edit/view/export records, assign ownership, manage activities, access all email threads, dashboards, and reports. Cannot manage system users, roles, or settings.'),
    ('00000000-0000-0000-0000-000000000005', 'SALES_REPRESENTATIVE',
        'Performs daily sales operations — can create/edit/view companies, contacts, deals, activities, send emails, view dashboards and reports. Cannot delete, export, assign owners, or manage users/roles.')
ON CONFLICT (name) DO UPDATE
    SET description = EXCLUDED.description;

-- --- 3. Ensure All Permissions Exist (idempotent catalog upsert) -------------
INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'company.view',              'View company records',                          'COMPANY'),
    (uuid_generate_v4(), 'company.create',            'Create company records',                        'COMPANY'),
    (uuid_generate_v4(), 'company.edit',              'Edit company records',                          'COMPANY'),
    (uuid_generate_v4(), 'company.delete',            'Delete company records',                        'COMPANY'),
    (uuid_generate_v4(), 'company.export',            'Export companies to CSV/Sheets',                'COMPANY'),
    (uuid_generate_v4(), 'company.assign_owner',      'Assign owner of a company record',              'COMPANY'),
    (uuid_generate_v4(), 'contact.view',              'View contact records',                          'CONTACT'),
    (uuid_generate_v4(), 'contact.create',            'Create contact records',                        'CONTACT'),
    (uuid_generate_v4(), 'contact.edit',              'Edit contact records',                          'CONTACT'),
    (uuid_generate_v4(), 'contact.delete',            'Delete contact records',                        'CONTACT'),
    (uuid_generate_v4(), 'contact.export',            'Export contacts to CSV/Sheets',                 'CONTACT'),
    (uuid_generate_v4(), 'contact.assign_owner',      'Assign owner of a contact record',              'CONTACT'),
    (uuid_generate_v4(), 'deal.view',                 'View deal records',                             'DEAL'),
    (uuid_generate_v4(), 'deal.create',               'Create deal records',                           'DEAL'),
    (uuid_generate_v4(), 'deal.edit',                 'Edit deal records',                             'DEAL'),
    (uuid_generate_v4(), 'deal.delete',               'Delete deal records',                           'DEAL'),
    (uuid_generate_v4(), 'deal.export',               'Export deals to CSV/Sheets',                    'DEAL'),
    (uuid_generate_v4(), 'deal.assign_owner',         'Assign owner of a deal record',                 'DEAL'),
    (uuid_generate_v4(), 'activity.view',             'View activities and timeline',                  'ACTIVITY'),
    (uuid_generate_v4(), 'activity.create',           'Create activities, notes, tasks',               'ACTIVITY'),
    (uuid_generate_v4(), 'activity.edit',             'Edit activity records',                         'ACTIVITY'),
    (uuid_generate_v4(), 'activity.delete',           'Delete activity records',                       'ACTIVITY'),
    (uuid_generate_v4(), 'activity.email.send',       'Send emails as activities',                     'ACTIVITY'),
    (uuid_generate_v4(), 'email.thread.view',         'View email threads',                            'EMAIL'),
    (uuid_generate_v4(), 'email.thread.reply',        'Reply to email threads',                        'EMAIL'),
    (uuid_generate_v4(), 'dashboard.view',            'View dashboards',                               'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.create',          'Create custom dashboards',                      'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.edit',            'Edit dashboards',                               'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.delete',          'Delete dashboards',                             'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.manage',          'Manage dashboard configurations',               'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.view_all_records','View dashboard metrics across all records',      'DASHBOARD'),
    (uuid_generate_v4(), 'report.create',             'Create custom reports',                         'REPORT'),
    (uuid_generate_v4(), 'report.edit',               'Edit existing reports',                         'REPORT'),
    (uuid_generate_v4(), 'report.delete',             'Delete reports',                                'REPORT'),
    (uuid_generate_v4(), 'report.view_all_records',   'View report metrics across all records',        'REPORT'),
    (uuid_generate_v4(), 'report.view',               'View reports',                                  'REPORTING'),
    (uuid_generate_v4(), 'report.manage',             'Manage report configurations',                  'REPORTING'),
    (uuid_generate_v4(), 'report.export',             'Export reports to Google Sheets/CSV',           'REPORTING'),
    (uuid_generate_v4(), 'user.view',                 'View users and their profiles',                 'ADMIN'),
    (uuid_generate_v4(), 'user.create',               'Create new CRM user accounts',                  'ADMIN'),
    (uuid_generate_v4(), 'user.edit',                 'Edit user details and status',                  'ADMIN'),
    (uuid_generate_v4(), 'user.deactivate',           'Deactivate user accounts',                      'ADMIN'),
    (uuid_generate_v4(), 'user.manage',               'Manage all user accounts',                      'ADMIN'),
    (uuid_generate_v4(), 'user.manage_roles',         'Assign roles to users',                         'ADMIN'),
    (uuid_generate_v4(), 'user.manage_permissions',   'Configure user permission overrides',            'ADMIN'),
    (uuid_generate_v4(), 'property.view',             'View custom properties',                        'ADMIN'),
    (uuid_generate_v4(), 'property.manage',           'Manage custom properties',                      'ADMIN'),
    (uuid_generate_v4(), 'audit.view',                'View system audit logs',                        'ADMIN'),
    (uuid_generate_v4(), 'permission.manage',         'Manage global permission definitions',           'ADMIN'),
    (uuid_generate_v4(), 'role.view',                 'View role definitions',                          'ADMIN'),
    (uuid_generate_v4(), 'role.manage',               'Manage role definitions',                        'ADMIN'),
    (uuid_generate_v4(), 'settings.manage',           'Manage system-level platform settings',          'ADMIN')
ON CONFLICT (name) DO NOTHING;

-- --- 4. Clear Existing Role-Permission Assignments for Managed Roles ----------
DELETE FROM role_permissions
WHERE role_id IN (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000005'
);

-- --- 5. SUPER_ADMIN: All Permissions -----------------------------------------
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000000', id FROM permissions
ON CONFLICT DO NOTHING;

-- --- 6. ADMIN permissions ----------------------------------------------------
-- CRM + User/Property/Audit management; NOT role.manage, permission.manage, settings.manage, user.manage_permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit', 'company.delete',
    'company.export', 'company.assign_owner',
    'contact.view', 'contact.create', 'contact.edit', 'contact.delete',
    'contact.export', 'contact.assign_owner',
    'deal.view', 'deal.create', 'deal.edit', 'deal.delete',
    'deal.export', 'deal.assign_owner',
    'activity.view', 'activity.create', 'activity.edit', 'activity.delete',
    'activity.email.send',
    'email.thread.view', 'email.thread.reply',
    'dashboard.view', 'dashboard.create', 'dashboard.edit', 'dashboard.delete',
    'dashboard.manage', 'dashboard.view_all_records',
    'report.view', 'report.create', 'report.edit', 'report.delete',
    'report.view_all_records', 'report.manage', 'report.export',
    'user.view', 'user.create', 'user.edit', 'user.deactivate',
    'user.manage', 'user.manage_roles',
    'property.view', 'property.manage',
    'audit.view', 'role.view'
)
ON CONFLICT DO NOTHING;

-- --- 7. SALES_MANAGER permissions --------------------------------------------
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000004', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit', 'company.export', 'company.assign_owner',
    'contact.view', 'contact.create', 'contact.edit', 'contact.export', 'contact.assign_owner',
    'deal.view', 'deal.create', 'deal.edit', 'deal.export', 'deal.assign_owner',
    'activity.view', 'activity.create', 'activity.edit', 'activity.delete', 'activity.email.send',
    'email.thread.view', 'email.thread.reply',
    'dashboard.view', 'dashboard.view_all_records',
    'report.view', 'report.create', 'report.edit', 'report.view_all_records',
    'report.manage', 'report.export'
)
ON CONFLICT DO NOTHING;

-- --- 8. SALES_REPRESENTATIVE permissions -------------------------------------
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000005', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit',
    'contact.view', 'contact.create', 'contact.edit',
    'deal.view', 'deal.create', 'deal.edit',
    'activity.view', 'activity.create', 'activity.edit', 'activity.email.send',
    'email.thread.view', 'email.thread.reply',
    'dashboard.view',
    'report.view'
)
ON CONFLICT DO NOTHING;

-- --- 9. VIEWER permissions ---------------------------------------------------
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000003', id FROM permissions
WHERE name IN (
    'company.view', 'contact.view', 'deal.view',
    'activity.view', 'email.thread.view',
    'dashboard.view', 'report.view'
)
ON CONFLICT DO NOTHING;

-- --- 10. Data Migration: Elevate Bootstrap Admins to SUPER_ADMIN -------------
UPDATE users
SET role_id = '00000000-0000-0000-0000-000000000000',
    is_active = true
WHERE LOWER(TRIM(email)) IN ('pardhesh.m@econz.net', 'dinesh.h@econz.net');

-- --- 11. Migrate Former USER-role Users to SALES_REPRESENTATIVE --------------
-- The old USER role had fixed UUID '00000000-0000-0000-0000-000000000002'.
UPDATE users
SET role_id = '00000000-0000-0000-0000-000000000005'
WHERE role_id = '00000000-0000-0000-0000-000000000002';

-- --- 12. Remove Legacy USER Role ---------------------------------------------
DELETE FROM role_permissions WHERE role_id = '00000000-0000-0000-0000-000000000002';
DELETE FROM roles WHERE id = '00000000-0000-0000-0000-000000000002' AND name = 'USER';
