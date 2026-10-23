-- V29: Server-managed Google OAuth (Stage 1).
-- Tokens are now obtained through a server-side authorization-code flow and refreshed by the
-- backend, so background jobs no longer depend on a browser session.
-- Purely additive: existing rows (browser-popup access tokens without a refresh token) are left
-- untouched and are simply treated as "not connected" by the token service.
ALTER TABLE user_oauth_tokens ADD COLUMN IF NOT EXISTS google_email VARCHAR(255);
ALTER TABLE user_oauth_tokens ADD COLUMN IF NOT EXISTS reauth_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_oauth_tokens ADD COLUMN IF NOT EXISTS reauth_reason TEXT;
ALTER TABLE user_oauth_tokens ADD COLUMN IF NOT EXISTS last_refreshed_at TIMESTAMP;
ALTER TABLE user_oauth_tokens ADD COLUMN IF NOT EXISTS granted_at TIMESTAMP;
-- Gmail integration gets the same explicit "needs reconnect" state as Calendar.
ALTER TABLE gmail_integration_state DROP CONSTRAINT IF EXISTS gmail_integration_state_integration_status_check;
ALTER TABLE gmail_integration_state ADD CONSTRAINT gmail_integration_state_integration_status_check CHECK (integration_status IN ('CONNECTED','DISCONNECTED','SCOPE_INCOMPLETE','ERROR','REAUTH_REQUIRED'));
