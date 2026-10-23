-- ─────────────────────────────────────────────────────────────────────────────
-- V8: Ownership & Record Ownership History Foundation
--
-- NOTE ON REMOVED FEATURES:
-- 1. Teams & Team Members: Removed from active system scope; will be implemented in a future release.
-- 2. Granular Record Sharing & Additional Users (record_access, record_users): Removed in favor
--    of the single primary owner model with action-based RBAC permissions.
-- 3. Automated Allocation: Round-robin / auto-assignment is out of scope and deferred.
--
-- ACTIVE CAPABILITIES (RETAINED):
-- - Single primary owner per record (owner_id on companies/contacts, deal_owner_id on deals).
-- - Transactional record_owner_history tracking all owner changes.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. RECORD OWNER HISTORY (ACTIVE) ─────────────────────────────────────────
-- object_type: COMPANY | CONTACT | DEAL
CREATE TABLE IF NOT EXISTS record_owner_history (
    id                UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type       VARCHAR(50)  NOT NULL CHECK (object_type IN ('COMPANY', 'CONTACT', 'DEAL')),
    record_id         UUID         NOT NULL,
    previous_owner_id UUID         REFERENCES users(id) ON DELETE SET NULL,
    new_owner_id      UUID         REFERENCES users(id) ON DELETE SET NULL,
    changed_by        UUID         NOT NULL REFERENCES users(id),
    change_reason     VARCHAR(255),
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_owner_history_record     ON record_owner_history (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_owner_history_changed_by ON record_owner_history (changed_by);

-- ─── 2. PRIMARY OWNER COLUMNS (ACTIVE) ───────────────────────────────────────
-- Add owner_id to companies and contacts (nullable; existing records unaffected).
-- Deals already use deal_owner_id and are NOT changed here.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE contacts  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_companies_owner_id ON companies (owner_id);
CREATE INDEX IF NOT EXISTS idx_contacts_owner_id  ON contacts  (owner_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- DEFERRED / REMOVED SCHEMAS (Kept commented for future reference if needed)
-- ─────────────────────────────────────────────────────────────────────────────
/*
-- teams (REMOVED - Deferred to future release)
CREATE TABLE IF NOT EXISTS teams (
    id             UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    name           VARCHAR(150) NOT NULL,
    description    TEXT,
    parent_team_id UUID         REFERENCES teams(id) ON DELETE SET NULL,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    updated_by     UUID         REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_name_active ON teams (LOWER(name)) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_teams_parent    ON teams (parent_team_id);
CREATE INDEX IF NOT EXISTS idx_teams_is_active ON teams (is_active);

-- team_members (REMOVED - Deferred to future release)
CREATE TABLE IF NOT EXISTS team_members (
    id         UUID      PRIMARY KEY DEFAULT uuid_generate_v4(),
    team_id    UUID      NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id    UUID      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_primary BOOLEAN   NOT NULL DEFAULT FALSE,
    joined_at  TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_team_member UNIQUE (team_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_primary_user ON team_members (user_id) WHERE is_primary = TRUE;
CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members (user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members (team_id);

-- record_users (REMOVED - Deferred to future release)
CREATE TABLE IF NOT EXISTS record_users (
    id                UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type       VARCHAR(50) NOT NULL CHECK (object_type IN ('COMPANY', 'CONTACT', 'DEAL')),
    record_id         UUID        NOT NULL,
    user_id           UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) NOT NULL DEFAULT 'ADDITIONAL_OWNER',
    created_by        UUID        NOT NULL REFERENCES users(id),
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP,
    CONSTRAINT uq_record_user UNIQUE (object_type, record_id, user_id, relationship_type)
);
CREATE INDEX IF NOT EXISTS idx_record_users_record ON record_users (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_record_users_user   ON record_users (user_id);

-- record_access (REMOVED - Deferred to future release)
CREATE TABLE IF NOT EXISTS record_access (
    id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type  VARCHAR(50) NOT NULL CHECK (object_type IN ('COMPANY', 'CONTACT', 'DEAL')),
    record_id    UUID        NOT NULL,
    user_id      UUID        REFERENCES users(id) ON DELETE CASCADE,
    team_id      UUID        REFERENCES teams(id) ON DELETE CASCADE,
    access_level VARCHAR(20) NOT NULL CHECK (access_level IN ('VIEW', 'EDIT')),
    created_by   UUID        NOT NULL REFERENCES users(id),
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP,
    CONSTRAINT chk_record_access_target CHECK (
        (user_id IS NOT NULL AND team_id IS NULL) OR
        (user_id IS NULL AND team_id IS NOT NULL)
    )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_record_access_uq_user ON record_access (object_type, record_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_record_access_uq_team ON record_access (object_type, record_id, team_id) WHERE team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_record_access_record ON record_access (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_record_access_user   ON record_access (user_id);
CREATE INDEX IF NOT EXISTS idx_record_access_team   ON record_access (team_id);
*/

