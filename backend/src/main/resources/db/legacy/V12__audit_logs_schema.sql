-- ─────────────────────────────────────────────────────────────────────────────
-- V12: Centralized Audit Logging Schema
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_logs (
    id            UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_user_id UUID         REFERENCES users(id) ON DELETE SET NULL,
    action        VARCHAR(100) NOT NULL,
    object_type   VARCHAR(50)  NOT NULL,
    record_id     UUID,
    description   TEXT,
    before_data   JSONB,
    after_data    JSONB,
    metadata      JSONB,
    ip_address    VARCHAR(45),
    user_agent    TEXT,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor      ON audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_object_rec ON audit_logs (object_type, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action     ON audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
