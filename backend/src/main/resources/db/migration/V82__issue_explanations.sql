-- =============================================================================
-- V82: a short "what probably happened" for an automatically detected issue.
--
-- The text is written by the AI assistant on request from the Bugs page, from the already cleaned issue text only,
-- and saved here. system_issue_explain_usage counts the explanations asked for each day so a daily cap can be kept.
-- Additive only: two new columns and one new table.
-- =============================================================================

ALTER TABLE system_issues ADD COLUMN IF NOT EXISTS explanation  TEXT;
ALTER TABLE system_issues ADD COLUMN IF NOT EXISTS explained_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS system_issue_explain_usage (
    day   DATE    PRIMARY KEY,
    calls INTEGER NOT NULL DEFAULT 0
);
