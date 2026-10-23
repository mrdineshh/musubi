-- Phase 8: Add report.export permission and assign to roles
-- report.view already exists from V2 seed; report.export is new

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'report.export', 'Export reports to Google Sheets', 'REPORTING')
ON CONFLICT (name) DO NOTHING;

-- ADMIN gets report.export
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM permissions WHERE name = 'report.export'
ON CONFLICT DO NOTHING;

-- USER gets report.export
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000002', id FROM permissions WHERE name = 'report.export'
ON CONFLICT DO NOTHING;

-- VIEWER does NOT get report.export (read-only)
