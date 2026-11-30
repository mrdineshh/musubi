-- =============================================================================
-- V80: Automatically detected issues
--
--   system_issues        - one row per distinct problem the system noticed by itself (repeats are counted, not copied)
--   system_issue_users   - who ran into it, only to count the people affected
--
-- Holds no message content, passwords, tokens or email addresses (removed before saving). Only Super Admins read it,
-- and rows not seen for the retention period (90 days) are deleted. Additive only: no existing table is touched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS system_issues (
    id              UUID          PRIMARY KEY,
    fingerprint     VARCHAR(64)   NOT NULL UNIQUE,
    source          VARCHAR(20)   NOT NULL,
    kind            VARCHAR(30)   NOT NULL,
    title           VARCHAR(300)  NOT NULL,
    location        VARCHAR(300),
    detail          TEXT,
    hits            BIGINT        NOT NULL DEFAULT 0,
    affected_users  INTEGER       NOT NULL DEFAULT 0,
    base_severity   SMALLINT      NOT NULL DEFAULT 0,
    severity        SMALLINT      NOT NULL DEFAULT 0,
    status          VARCHAR(20)   NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN', 'RESOLVED', 'IGNORED')),
    reopened_count  INTEGER       NOT NULL DEFAULT 0,
    first_seen      TIMESTAMP     NOT NULL,
    last_seen       TIMESTAMP     NOT NULL,
    last_revision   VARCHAR(100),
    resolved_at     TIMESTAMP,
    resolved_by_name VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_system_issues_status ON system_issues (status, severity DESC, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_system_issues_last_seen ON system_issues (last_seen);

CREATE TABLE IF NOT EXISTS system_issue_users (
    issue_id UUID NOT NULL REFERENCES system_issues(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL,
    PRIMARY KEY (issue_id, user_id)
);
