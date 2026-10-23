-- ─────────────────────────────────────────────────────────────────────────────
-- V9: User-Specific Permissions Overrides Schema
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_permissions (
    id            UUID      PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission_id UUID      NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    granted       BOOLEAN   NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by    UUID      REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT uq_user_permission UNIQUE (user_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_perm ON user_permissions (permission_id);
