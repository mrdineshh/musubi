-- =============================================================================
-- V17: Teams, Team Membership, and Team-Based Record Assignment
--
-- Key design decisions (approved in implementation plan):
--   1. Team name uniqueness is GLOBAL (active + inactive) — no partial index.
--   2. team_members has no is_active; membership is hard-deleted on removal.
--   3. At most one is_primary=TRUE per user enforced by partial UNIQUE index.
--   4. assigned_team_id on companies/contacts/deals is independent of owner_id.
--   5. Permission seeds use fixed role UUIDs from V16.
-- =============================================================================

-- ─── 1. teams ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS teams (
    id                UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    name              VARCHAR(150)  NOT NULL,
    description       TEXT,
    manager_user_id   UUID          NOT NULL REFERENCES users(id),
    is_active         BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by        UUID          REFERENCES users(id) ON DELETE SET NULL,
    updated_by        UUID          REFERENCES users(id) ON DELETE SET NULL
);

-- Global unique name (all statuses) — prevents ambiguity in selectors and audit trails.
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_name_unique ON teams (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_teams_manager            ON teams (manager_user_id);
CREATE INDEX IF NOT EXISTS idx_teams_is_active          ON teams (is_active);

-- ─── 2. team_members ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS team_members (
    id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id     UUID        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_primary  BOOLEAN     NOT NULL DEFAULT FALSE,
    joined_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_team_member UNIQUE (team_id, user_id)
);

-- Enforces at most one primary team per user across ALL teams.
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_primary_user
    ON team_members (user_id) WHERE is_primary = TRUE;

CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members (user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members (team_id);

-- ─── 3. assigned_team_id on CRM record tables ────────────────────────────────

ALTER TABLE companies ADD COLUMN IF NOT EXISTS assigned_team_id UUID REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE contacts  ADD COLUMN IF NOT EXISTS assigned_team_id UUID REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE deals     ADD COLUMN IF NOT EXISTS assigned_team_id UUID REFERENCES teams(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_companies_assigned_team ON companies (assigned_team_id);
CREATE INDEX IF NOT EXISTS idx_contacts_assigned_team  ON contacts  (assigned_team_id);
CREATE INDEX IF NOT EXISTS idx_deals_assigned_team     ON deals     (assigned_team_id);

-- ─── 4. Seed Team Permissions ────────────────────────────────────────────────
-- Idempotent: ON CONFLICT (name) DO NOTHING
-- permissions.name is UNIQUE NOT NULL (confirmed in V2__rbac_schema.sql).

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'team.create',
        'Create a new team (requires specifying an active SALES_MANAGER as manager)', 'TEAM'),
    (uuid_generate_v4(), 'team.view',
        'View teams and their basic information', 'TEAM'),
    (uuid_generate_v4(), 'team.edit',
        'Edit team name and description', 'TEAM'),
    (uuid_generate_v4(), 'team.delete',
        'Permanently delete a team and remove all memberships and record associations', 'TEAM'),
    (uuid_generate_v4(), 'team.activate',
        'Reactivate a deactivated team', 'TEAM'),
    (uuid_generate_v4(), 'team.deactivate',
        'Deactivate a team (soft-deactivation; clears primary flags)', 'TEAM'),
    (uuid_generate_v4(), 'team.assign_manager',
        'Reassign the manager of an existing team to another active SALES_MANAGER', 'TEAM'),
    (uuid_generate_v4(), 'team.view_members',
        'View the member list of a team', 'TEAM'),
    (uuid_generate_v4(), 'team.manage_members',
        'Add or remove team members (SALES_MANAGER scope: only their own teams)', 'TEAM'),
    (uuid_generate_v4(), 'team.assign_records',
        'Assign CRM records to a team (SALES_MANAGER scope: only teams they manage)', 'TEAM'),
    (uuid_generate_v4(), 'team.assign_users',
        'Assign a CRM record to a specific team member as individual owner', 'TEAM'),
    (uuid_generate_v4(), 'team.manage_primary_team',
        'Set or change the primary team of another user (self-management requires no permission)', 'TEAM')
ON CONFLICT (name) DO NOTHING;

-- ─── 5. Map permissions to roles ─────────────────────────────────────────────
-- Fixed role UUIDs from V16:
--   SUPER_ADMIN  = 00000000-0000-0000-0000-000000000000
--   ADMIN        = 00000000-0000-0000-0000-000000000001
--   VIEWER       = 00000000-0000-0000-0000-000000000003
--   SALES_MANAGER        = 00000000-0000-0000-0000-000000000004
--   SALES_REPRESENTATIVE = 00000000-0000-0000-0000-000000000005

-- SUPER_ADMIN and ADMIN: all TEAM permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN')
  AND p.module = 'TEAM'
ON CONFLICT DO NOTHING;

-- SALES_MANAGER: operational permissions (scoped at service layer to managed teams)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name = 'SALES_MANAGER'
  AND p.name IN (
      'team.view',
      'team.view_members',
      'team.manage_members',
      'team.assign_records',
      'team.assign_users'
  )
ON CONFLICT DO NOTHING;

-- SALES_REPRESENTATIVE and VIEWER: read-only
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.name IN ('SALES_REPRESENTATIVE', 'VIEWER')
  AND p.name IN ('team.view', 'team.view_members')
ON CONFLICT DO NOTHING;
