-- =============================================================================
-- V20: Saved Views
--
-- Adds a generic reusable Saved Views framework for Companies, Contacts and Deals.
--
-- Tables created:
--   1. crm_views             — the view definition (name, type, sharing, sort)
--   2. crm_view_filter_groups — AND groups; groups are combined with OR
--   3. crm_view_filters       — individual conditions inside a group
--   4. crm_view_columns       — per-view column order/selection
--   5. crm_view_shares        — explicit user/team sharing rows
--   6. user_view_preferences  — per-user default & pinned tabs per object type
--
-- Security rules (enforced at service layer):
--   • A View NEVER grants record access.
--   • Sharing a View only exposes its query/display configuration.
--   • Record Visibility (record_user_shares, record_team_access) is unchanged.
--   • System views (is_system = TRUE) may only be deleted by SUPER_ADMIN.
-- =============================================================================

-- ─── 1. crm_views ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS crm_views (
    id              UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    object_type     VARCHAR(20) NOT NULL CHECK (object_type IN ('COMPANY','CONTACT','DEAL')),
    name            VARCHAR(255) NOT NULL,
    is_system       BOOLEAN     NOT NULL DEFAULT FALSE,
    sharing_level   VARCHAR(20) NOT NULL DEFAULT 'PRIVATE'
                    CHECK (sharing_level IN ('PRIVATE','EVERYONE','TEAM','CUSTOM')),
    sort_field      VARCHAR(255),
    sort_direction  VARCHAR(10)  DEFAULT 'desc'
                    CHECK (sort_direction IN ('asc','desc')),
    created_by      UUID        NOT NULL REFERENCES users(id),
    updated_by      UUID        REFERENCES users(id),
    created_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_crm_views_object_type ON crm_views (object_type);
CREATE INDEX IF NOT EXISTS idx_crm_views_created_by  ON crm_views (created_by);

-- ─── 2. crm_view_filter_groups ───────────────────────────────────────────────
-- Conditions within one group are ANDed; groups are ORed.

CREATE TABLE IF NOT EXISTS crm_view_filter_groups (
    id          UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
    view_id     UUID    NOT NULL REFERENCES crm_views(id) ON DELETE CASCADE,
    group_order INT     NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cvfg_view ON crm_view_filter_groups (view_id);

-- ─── 3. crm_view_filters ─────────────────────────────────────────────────────
-- property_key is a standard entity field name (e.g. "industry") or "__cp_<internalName>"
-- for a custom property.
-- value is JSON-encoded: a single string, a number, or an array for multi-value operators.

CREATE TABLE IF NOT EXISTS crm_view_filters (
    id              UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    view_id         UUID        NOT NULL REFERENCES crm_views(id) ON DELETE CASCADE,
    filter_group_id UUID        NOT NULL REFERENCES crm_view_filter_groups(id) ON DELETE CASCADE,
    property_key    VARCHAR(255) NOT NULL,
    operator        VARCHAR(50)  NOT NULL,
    value           TEXT,
    filter_order    INT         NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cvf_view  ON crm_view_filters (view_id);
CREATE INDEX IF NOT EXISTS idx_cvf_group ON crm_view_filters (filter_group_id);

-- ─── 4. crm_view_columns ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS crm_view_columns (
    id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    view_id       UUID        NOT NULL REFERENCES crm_views(id) ON DELETE CASCADE,
    property_key  VARCHAR(255) NOT NULL,
    display_order INT         NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cvc_view ON crm_view_columns (view_id);

-- ─── 5. crm_view_shares ──────────────────────────────────────────────────────
-- Active when sharing_level = 'TEAM' or 'CUSTOM'.
-- A row targets EITHER a user OR a team, never both.

CREATE TABLE IF NOT EXISTS crm_view_shares (
    id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    view_id    UUID        NOT NULL REFERENCES crm_views(id) ON DELETE CASCADE,
    share_type VARCHAR(10) NOT NULL CHECK (share_type IN ('USER','TEAM')),
    user_id    UUID        REFERENCES users(id) ON DELETE CASCADE,
    team_id    UUID        REFERENCES teams(id) ON DELETE CASCADE,
    CONSTRAINT ck_cvs_target CHECK (
        (share_type = 'USER' AND user_id IS NOT NULL AND team_id IS NULL)
     OR (share_type = 'TEAM' AND team_id IS NOT NULL AND user_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_cvs_view ON crm_view_shares (view_id);
CREATE INDEX IF NOT EXISTS idx_cvs_user ON crm_view_shares (user_id);
CREATE INDEX IF NOT EXISTS idx_cvs_team ON crm_view_shares (team_id);

-- ─── 6. user_view_preferences ────────────────────────────────────────────────
-- Stores per-user, per-object-type personalisation:
--   is_default  — which view to open by default on the page
--   is_pinned   — whether the tab appears in the tab strip
--   pin_order   — ordering of pinned tabs

CREATE TABLE IF NOT EXISTS user_view_preferences (
    id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    object_type VARCHAR(20) NOT NULL CHECK (object_type IN ('COMPANY','CONTACT','DEAL')),
    view_id     UUID        NOT NULL REFERENCES crm_views(id) ON DELETE CASCADE,
    is_default  BOOLEAN     NOT NULL DEFAULT FALSE,
    is_pinned   BOOLEAN     NOT NULL DEFAULT TRUE,
    pin_order   INT         NOT NULL DEFAULT 0,
    CONSTRAINT uq_uvp_user_object_view UNIQUE (user_id, object_type, view_id)
);

CREATE INDEX IF NOT EXISTS idx_uvp_user_object ON user_view_preferences (user_id, object_type);
