-- =============================================================================
-- V35: Saved reports for the Report Builder
--
--   saved_reports - one row per saved report definition. The definition itself
--   (object, columns, filters, grouping, metrics, sort, date range) is stored
--   as JSONB so the builder can evolve without schema changes.
--
-- Security: a PRIVATE report is only visible to its owner; EVERYONE reports are
-- visible to all users but still run against each viewer's own record visibility.
-- Additive only: no existing table is touched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS saved_reports (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         VARCHAR(200) NOT NULL,
    description  VARCHAR(1000),
    object_type  VARCHAR(20)  NOT NULL,
    definition   JSONB        NOT NULL,
    sharing      VARCHAR(20)  NOT NULL DEFAULT 'PRIVATE' CHECK (sharing IN ('PRIVATE', 'EVERYONE')),
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_saved_reports_owner   ON saved_reports (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_reports_sharing ON saved_reports (sharing, updated_at DESC);
