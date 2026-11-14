-- Users are no longer deactivated: when someone leaves they are deleted (after their records are handed on).
-- The application stops reading users.is_active. The column stays for now, defaulting to TRUE, so a rollback to the
-- previous release still works; drop it in a later release.
UPDATE users SET is_active = TRUE WHERE is_active = FALSE;
ALTER TABLE users ALTER COLUMN is_active SET DEFAULT TRUE;

-- The permission that guarded deactivation already guards deleting a user: give it the right name.
-- Role grants and user overrides point at the permission's id, so they carry over unchanged.
UPDATE permissions
   SET name = 'user.delete',
       description = 'Delete user accounts'
 WHERE name = 'user.deactivate'
   AND NOT EXISTS (SELECT 1 FROM permissions WHERE name = 'user.delete');
