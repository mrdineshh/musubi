-- Deactivation is back: anyone in the organisation can sign up, so deleting a person no longer keeps them out.
-- V68 dropped users.is_active; this adds it again. Everyone who exists starts active, and the default keeps an older
-- revision of the application (which does not know the column) able to create users, so rolling the code back is safe.
-- Note that an older revision ignores the column: a deactivated person could sign in again while it is rolled back.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
