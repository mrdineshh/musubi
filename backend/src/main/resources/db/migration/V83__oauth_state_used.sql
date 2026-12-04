-- =============================================================================
-- V83: Google sign-in "state" values can be used once.
--
-- The state sent to Google is signed and expires after 10 minutes. Each one carries a random nonce; when Google sends
-- the browser back, the nonce is written here, and a second return with the same state is refused. Rows are removed
-- after they expire. Additive only: one new table.
-- =============================================================================

CREATE TABLE IF NOT EXISTS oauth_state_used (
    nonce      VARCHAR(64) PRIMARY KEY,
    expires_at TIMESTAMP   NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_state_used_expires ON oauth_state_used (expires_at);
