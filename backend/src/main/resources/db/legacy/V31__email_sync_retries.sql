-- V31: Email sync retry queue + activity_id nullable (Stage 2 hardening).
--
-- 1. email_messages.activity_id must be nullable: a message whose Gmail copy was deleted keeps its row (state
--    DELETED) but loses its timeline activity. (This was V26, which was never wired into the startup runner, so the
--    production column was still NOT NULL and every deletion sync failed.)
-- 2. email_sync_retries: a single failing mailbox change must never block a user's whole sync. The history cursor
--    advances and the failed item is queued here, to be retried with back-off by EmailSyncRetryScheduler.

ALTER TABLE email_messages ALTER COLUMN activity_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS email_sync_retries (
    id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind             VARCHAR(10)  NOT NULL CHECK (kind IN ('ADDED','DELETED')),
    gmail_message_id VARCHAR(255) NOT NULL,
    attempts         INT          NOT NULL DEFAULT 1,
    status           VARCHAR(10)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','GAVE_UP')),
    last_error       TEXT,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_attempt_at  TIMESTAMP,
    next_attempt_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_email_sync_retry UNIQUE (user_id, kind, gmail_message_id)
);

CREATE INDEX IF NOT EXISTS idx_email_sync_retries_due ON email_sync_retries (status, next_attempt_at);
