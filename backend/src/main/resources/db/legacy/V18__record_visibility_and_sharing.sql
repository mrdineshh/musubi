-- =============================================================================
-- V18: Record Visibility & Record-Level Sharing
--
-- Two new concepts:
--   1. user_visibility_config  — per-user flags (Created/Owned/Shared/Team/All)
--   2. record_team_access      — per-record, per-team permissions (canView always TRUE)
--   3. record_user_shares      — per-record, per-user permissions (canView always TRUE)
--
-- Key rules enforced here:
--   • can_view = TRUE is mandatory (CHECK constraint on both sharing tables)
--   • record_team_access is the SOLE source of truth for team-level record access
--   • assigned_team_id is retained for display/UI purposes only
--   • Admin/Super Admin visibility config is stored but IGNORED by access logic
-- =============================================================================

-- ─── 1. user_visibility_config ───────────────────────────────────────────────
-- One row per user. Determines which record categories a user can see.
-- Managed by Admin / Super Admin only (enforced at service layer).
-- For ADMIN and SUPER_ADMIN rows: stored but bypassed by RecordAccessService (Step 1 shortcut).

CREATE TABLE IF NOT EXISTS user_visibility_config (
    user_id          UUID      PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    can_see_created  BOOLEAN   NOT NULL DEFAULT TRUE,
    can_see_owned    BOOLEAN   NOT NULL DEFAULT TRUE,
    can_see_shared   BOOLEAN   NOT NULL DEFAULT TRUE,
    can_see_team     BOOLEAN   NOT NULL DEFAULT FALSE,
    can_see_all      BOOLEAN   NOT NULL DEFAULT FALSE,
    updated_by       UUID      REFERENCES users(id) ON DELETE SET NULL,
    updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_uvc_user ON user_visibility_config (user_id);

-- ─── 2. Seed user_visibility_config for all EXISTING users ───────────────────
-- Defaults are role-based. Admin can change non-admin users later.
-- SUPER_ADMIN / ADMIN   → all flags TRUE
-- SALES_MANAGER         → created, owned, shared, team = TRUE; all = FALSE
-- SALES_REPRESENTATIVE  → created, owned, shared = TRUE; team, all = FALSE
-- VIEWER                → owned, shared = TRUE; created, team, all = FALSE

INSERT INTO user_visibility_config (
    user_id, can_see_created, can_see_owned, can_see_shared, can_see_team, can_see_all
)
SELECT
    u.id,
    CASE WHEN r.name IN ('SUPER_ADMIN','ADMIN','SALES_MANAGER','SALES_REPRESENTATIVE') THEN TRUE ELSE FALSE END,
    TRUE,
    TRUE,
    CASE WHEN r.name IN ('SUPER_ADMIN','ADMIN','SALES_MANAGER') THEN TRUE ELSE FALSE END,
    CASE WHEN r.name IN ('SUPER_ADMIN','ADMIN') THEN TRUE ELSE FALSE END
FROM users u
LEFT JOIN roles r ON u.role_id = r.id
ON CONFLICT (user_id) DO NOTHING;

-- ─── 3. record_team_access ────────────────────────────────────────────────────
-- Per-record, per-team permissions with independent boolean flags.
-- can_view is ALWAYS TRUE (enforced by CHECK constraint and backend validation).
-- This table is the sole source of truth for team-level record access.
-- assigned_team_id on companies/contacts/deals is for display only after V18.

CREATE TABLE IF NOT EXISTS record_team_access (
    id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type  VARCHAR(50) NOT NULL CHECK (object_type IN ('COMPANY','CONTACT','DEAL')),
    record_id    UUID        NOT NULL,
    team_id      UUID        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    can_view     BOOLEAN     NOT NULL DEFAULT TRUE,
    can_edit     BOOLEAN     NOT NULL DEFAULT FALSE,
    can_activity BOOLEAN     NOT NULL DEFAULT FALSE,
    granted_by   UUID        NOT NULL REFERENCES users(id),
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_record_team_access UNIQUE (object_type, record_id, team_id),
    CONSTRAINT chk_rta_view_required CHECK (can_view = TRUE)
);

CREATE INDEX IF NOT EXISTS idx_rta_record ON record_team_access (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_rta_team   ON record_team_access (team_id);

-- ─── 4. Migrate existing assigned_team_id → record_team_access ───────────────
-- Every record that already has an assigned_team_id gets a View-only entry.
-- The fallback granted_by uses created_by, or the first Super Admin if null.

INSERT INTO record_team_access (object_type, record_id, team_id, can_view, can_edit, can_activity, granted_by)
SELECT
    'COMPANY',
    c.id,
    c.assigned_team_id,
    TRUE, FALSE, FALSE,
    COALESCE(
        c.created_by,
        (SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id
         WHERE r.name = 'SUPER_ADMIN' AND u.is_active = TRUE LIMIT 1)
    )
FROM companies c
WHERE c.assigned_team_id IS NOT NULL
ON CONFLICT (object_type, record_id, team_id) DO NOTHING;

INSERT INTO record_team_access (object_type, record_id, team_id, can_view, can_edit, can_activity, granted_by)
SELECT
    'CONTACT',
    ct.id,
    ct.assigned_team_id,
    TRUE, FALSE, FALSE,
    COALESCE(
        ct.created_by,
        (SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id
         WHERE r.name = 'SUPER_ADMIN' AND u.is_active = TRUE LIMIT 1)
    )
FROM contacts ct
WHERE ct.assigned_team_id IS NOT NULL
ON CONFLICT (object_type, record_id, team_id) DO NOTHING;

INSERT INTO record_team_access (object_type, record_id, team_id, can_view, can_edit, can_activity, granted_by)
SELECT
    'DEAL',
    d.id,
    d.assigned_team_id,
    TRUE, FALSE, FALSE,
    COALESCE(
        d.created_by,
        (SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id
         WHERE r.name = 'SUPER_ADMIN' AND u.is_active = TRUE LIMIT 1)
    )
FROM deals d
WHERE d.assigned_team_id IS NOT NULL
ON CONFLICT (object_type, record_id, team_id) DO NOTHING;

-- ─── 5. record_user_shares ────────────────────────────────────────────────────
-- Per-record, per-user permissions with independent boolean flags.
-- can_view is ALWAYS TRUE (enforced by CHECK constraint and backend validation).

CREATE TABLE IF NOT EXISTS record_user_shares (
    id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type  VARCHAR(50) NOT NULL CHECK (object_type IN ('COMPANY','CONTACT','DEAL')),
    record_id    UUID        NOT NULL,
    user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    share_title  VARCHAR(100),
    can_view     BOOLEAN     NOT NULL DEFAULT TRUE,
    can_edit     BOOLEAN     NOT NULL DEFAULT FALSE,
    can_activity BOOLEAN     NOT NULL DEFAULT FALSE,
    granted_by   UUID        NOT NULL REFERENCES users(id),
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_record_user_share UNIQUE (object_type, record_id, user_id),
    CONSTRAINT chk_rus_view_required CHECK (can_view = TRUE)
);

CREATE INDEX IF NOT EXISTS idx_rus_record ON record_user_shares (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_rus_user   ON record_user_shares (user_id);

-- ─── 6. New Permissions ───────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'sharing.manage_users',
        'Manage individual user shares on records (Primary Owner or Admin only)', 'SHARING'),
    (uuid_generate_v4(), 'sharing.manage_teams',
        'Manage team access on records (Admin: any active team; Sales Manager: managed teams only)', 'SHARING'),
    (uuid_generate_v4(), 'visibility.configure',
        'Configure user-level visibility settings — Admin and Super Admin only', 'ADMIN')
ON CONFLICT (name) DO NOTHING;

-- SUPER_ADMIN and ADMIN: all three permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN')
  AND p.name IN ('sharing.manage_users', 'sharing.manage_teams', 'visibility.configure')
ON CONFLICT DO NOTHING;

-- SALES_MANAGER: team sharing only (scoped at service layer to managed teams)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'SALES_MANAGER'
  AND p.name = 'sharing.manage_teams'
ON CONFLICT DO NOTHING;

-- No sharing permissions for SALES_REPRESENTATIVE or VIEWER.
-- Primary Owner authority for individual sharing is a service-layer contextual check, not RBAC.
