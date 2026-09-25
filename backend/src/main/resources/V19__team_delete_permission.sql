-- =============================================================================
-- V19: Add team.delete permission and assign to ADMIN and SUPER_ADMIN
-- =============================================================================

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'team.delete', 'Permanently delete a team and remove all memberships and record associations', 'TEAM')
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN')
  AND p.name = 'team.delete'
ON CONFLICT DO NOTHING;
