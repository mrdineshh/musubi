-- Insert Roles
INSERT INTO roles (id, name, description) VALUES
    ('00000000-0000-0000-0000-000000000001', 'ADMIN', 'Administrator with full system access'),
    ('00000000-0000-0000-0000-000000000002', 'USER', 'Standard user with CRM read/write access'),
    ('00000000-0000-0000-0000-000000000003', 'VIEWER', 'Read-only access to CRM data')
ON CONFLICT (name) DO NOTHING;

-- Insert Permissions
INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'company.view', 'View companies', 'COMPANY'),
    (uuid_generate_v4(), 'company.create', 'Create companies', 'COMPANY'),
    (uuid_generate_v4(), 'company.edit', 'Edit companies', 'COMPANY'),
    (uuid_generate_v4(), 'company.delete', 'Delete companies', 'COMPANY'),
    (uuid_generate_v4(), 'contact.view', 'View contacts', 'CONTACT'),
    (uuid_generate_v4(), 'contact.create', 'Create contacts', 'CONTACT'),
    (uuid_generate_v4(), 'contact.edit', 'Edit contacts', 'CONTACT'),
    (uuid_generate_v4(), 'contact.delete', 'Delete contacts', 'CONTACT'),
    (uuid_generate_v4(), 'deal.view', 'View deals', 'DEAL'),
    (uuid_generate_v4(), 'deal.create', 'Create deals', 'DEAL'),
    (uuid_generate_v4(), 'deal.edit', 'Edit deals', 'DEAL'),
    (uuid_generate_v4(), 'deal.delete', 'Delete deals', 'DEAL'),
    (uuid_generate_v4(), 'activity.view', 'View activities', 'ACTIVITY'),
    (uuid_generate_v4(), 'activity.create', 'Create activities', 'ACTIVITY'),
    (uuid_generate_v4(), 'activity.edit', 'Edit activities', 'ACTIVITY'),
    (uuid_generate_v4(), 'activity.delete', 'Delete activities', 'ACTIVITY'),
    (uuid_generate_v4(), 'activity.email.send', 'Send emails', 'ACTIVITY'),
    (uuid_generate_v4(), 'email.thread.view', 'View email threads', 'EMAIL'),
    (uuid_generate_v4(), 'email.thread.reply', 'Reply to email threads', 'EMAIL'),
    (uuid_generate_v4(), 'report.view', 'View reports', 'REPORTING'),
    (uuid_generate_v4(), 'report.manage', 'Manage reports', 'REPORTING'),
    (uuid_generate_v4(), 'dashboard.view', 'View dashboards', 'DASHBOARD'),
    (uuid_generate_v4(), 'dashboard.manage', 'Manage dashboards', 'DASHBOARD'),
    (uuid_generate_v4(), 'user.view', 'View users', 'ADMIN'),
    (uuid_generate_v4(), 'user.manage', 'Manage users', 'ADMIN'),
    (uuid_generate_v4(), 'role.view', 'View roles', 'ADMIN'),
    (uuid_generate_v4(), 'role.manage', 'Manage roles', 'ADMIN'),
    (uuid_generate_v4(), 'permission.manage', 'Manage permissions', 'ADMIN'),
    (uuid_generate_v4(), 'property.view', 'View custom properties', 'ADMIN'),
    (uuid_generate_v4(), 'property.manage', 'Manage custom properties', 'ADMIN')
ON CONFLICT (name) DO NOTHING;

-- Assign ALL permissions to ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM permissions
ON CONFLICT DO NOTHING;

-- Assign read/write permissions to USER
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000002', id FROM permissions
WHERE name IN (
    'company.view', 'company.create', 'company.edit', 'company.delete',
    'contact.view', 'contact.create', 'contact.edit', 'contact.delete',
    'deal.view', 'deal.create', 'deal.edit', 'deal.delete',
    'activity.view', 'activity.create', 'activity.edit', 'activity.delete', 'activity.email.send',
    'email.thread.view', 'email.thread.reply',
    'report.view', 'dashboard.view'
)
ON CONFLICT DO NOTHING;

-- Assign read-only permissions to VIEWER
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000003', id FROM permissions
WHERE name IN (
    'company.view',
    'contact.view',
    'deal.view',
    'activity.view',
    'email.thread.view',
    'report.view',
    'dashboard.view'
)
ON CONFLICT DO NOTHING;

-- Assign Admin role and active status to specific users
UPDATE users 
SET role_id = '00000000-0000-0000-0000-000000000001', is_active = true 
WHERE email IN ('pardhesh.m@econz.net', 'dinesh.h@econz.net');
