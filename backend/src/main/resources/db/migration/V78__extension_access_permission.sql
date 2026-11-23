-- =============================================================================
-- V78: Who sees the Musubi browser extension
--
-- The extension (Gmail / Calendar side panel) is switched on per person. The switch is the permission 'extension.use':
-- an administrator grants or revokes it per user (Admin > Extension access), or per role. Only the super admin role has it
-- by default, so nobody else sees the extension until they are selected.
--
-- Safety net for removing the hard-coded super admin address from the code: the super admin is now whoever holds the
-- SUPER_ADMIN role. If no user holds it (it should never happen), the original owner gets it back so nobody is locked out.
-- =============================================================================

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'extension.use', 'See and use the Musubi browser extension in Gmail and Google Calendar', 'EXTENSION')
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'extension.use'
WHERE r.id = '00000000-0000-0000-0000-000000000000'
ON CONFLICT DO NOTHING;

UPDATE users
   SET role_id = '00000000-0000-0000-0000-000000000000'
 WHERE LOWER(email) = 'pardhesh.m@econz.net'
   AND NOT EXISTS (SELECT 1 FROM users WHERE role_id = '00000000-0000-0000-0000-000000000000');
