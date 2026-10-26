-- =============================================================================
-- V42: Bug reports
--
--   bug_reports            - what a user reported: description, page, status, who solved it
--   bug_report_screenshots - the optional screenshot (kept apart so lists never load image bytes)
--
-- Anyone signed in can report a bug. Reading and resolving reports needs bug.manage, which only
-- SUPER_ADMIN has by default (an administrator can grant it to others under Admin > Permissions).
-- Additive only: no existing table is touched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS bug_reports (
    id              UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id     UUID          REFERENCES users(id) ON DELETE SET NULL,
    reporter_name   VARCHAR(255),
    reporter_email  VARCHAR(255),
    description     TEXT          NOT NULL,
    page_url        VARCHAR(1000),
    user_agent      VARCHAR(500),
    status          VARCHAR(20)   NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN', 'COMPLETED')),
    has_screenshot  BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_by     UUID          REFERENCES users(id) ON DELETE SET NULL,
    resolved_by_name VARCHAR(255),
    resolved_at     TIMESTAMP,
    resolution_note VARCHAR(1000)
);

CREATE INDEX IF NOT EXISTS idx_bug_reports_status_created ON bug_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bug_reports_reporter       ON bug_reports (reporter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bug_report_screenshots (
    bug_report_id UUID        PRIMARY KEY REFERENCES bug_reports(id) ON DELETE CASCADE,
    content_type  VARCHAR(50) NOT NULL,
    data          BYTEA       NOT NULL
);

-- ─── Permission ──────────────────────────────────────────────────────────────

INSERT INTO permissions (id, name, description, module) VALUES
    (uuid_generate_v4(), 'bug.manage', 'View reported bugs and mark them completed', 'BUG')
ON CONFLICT (name) DO NOTHING;

-- SUPER_ADMIN (…0) only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'bug.manage'
WHERE r.id = '00000000-0000-0000-0000-000000000000'
ON CONFLICT DO NOTHING;
