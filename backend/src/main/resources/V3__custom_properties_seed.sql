-- Phase 2: Add custom property permissions to existing RBAC setup
-- property.view  → ADMIN, USER, VIEWER can see the property definitions (needed for the panel to render)
-- property.manage → ADMIN only can create/edit/delete custom property definitions

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'property.view',   'View custom property definitions',           'PROPERTY'),
    (uuid_generate_v4(), 'property.manage', 'Create, edit and delete custom properties',  'PROPERTY')
ON CONFLICT (name) DO NOTHING;

-- Grant property.view to ADMIN, USER, VIEWER
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name IN ('ADMIN', 'USER', 'VIEWER')
  AND p.name = 'property.view'
ON CONFLICT DO NOTHING;

-- Grant property.manage to ADMIN only
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, permissions p
WHERE r.name = 'ADMIN'
  AND p.name = 'property.manage'
ON CONFLICT DO NOTHING;
