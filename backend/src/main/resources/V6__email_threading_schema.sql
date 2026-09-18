-- ─────────────────────────────────────────────────────────────────────────────
-- V6: Email Threading + Gmail Integration
-- Phase 7 of Econz CRM.
-- All changes are ADDITIVE. Existing tables are NOT modified (except ALTER ADD).
-- Apply manually to Cloud SQL (consistent with V2–V5 approach).
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── email_threads ────────────────────────────────────────────────────────────
-- One row per Gmail thread that was INITIATED from Econz CRM.
-- This table is the gate: inbound replies are processed ONLY if the
-- gmail_thread_id already exists here. Client-initiated emails that do not
-- correspond to an existing row are silently ignored.
CREATE TABLE IF NOT EXISTS email_threads (
    id                         UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    gmail_thread_id            VARCHAR(255) NOT NULL UNIQUE,
    subject                    VARCHAR(500),                   -- original subject from the CRM-initiated send
    external_participant_email VARCHAR(255) NOT NULL,          -- the external (non-CRM) participant's email
    initiated_by               UUID         REFERENCES users(id),  -- CRM user who sent the first email
    message_count              INT          NOT NULL DEFAULT 0,
    last_message_at            TIMESTAMP,
    created_at                 TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                 TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_threads_gmail_thread ON email_threads (gmail_thread_id);
CREATE INDEX IF NOT EXISTS idx_email_threads_initiated_by ON email_threads (initiated_by);

-- ─── email_thread_associations ────────────────────────────────────────────────
-- Authoritative CRM associations for each tracked email thread.
-- Populated ONCE when the original CRM email is sent. NEVER modified after.
-- Every subsequent reply (inbound or outbound) inherits these associations.
-- This ensures association correctness is determined by the original CRM context,
-- not re-derived per message.
CREATE TABLE IF NOT EXISTS email_thread_associations (
    id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id   UUID        NOT NULL REFERENCES email_threads(id) ON DELETE CASCADE,
    object_type VARCHAR(20) NOT NULL,   -- CONTACT, COMPANY, DEAL
    record_id   UUID        NOT NULL,
    CONSTRAINT uq_thread_assoc UNIQUE (thread_id, object_type, record_id)
);

CREATE INDEX IF NOT EXISTS idx_thread_assoc_thread ON email_thread_associations (thread_id);

-- ─── email_messages ───────────────────────────────────────────────────────────
-- One row per individual email message (sent or received).
-- This is the AUTHORITATIVE store for all Gmail-specific and RFC2822 identifiers.
-- The activities table mirrors only the 3 thin lookup columns (see ALTER below).
CREATE TABLE IF NOT EXISTS email_messages (
    id                UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id         UUID         NOT NULL REFERENCES email_threads(id),
    activity_id       UUID         NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    gmail_message_id  VARCHAR(255) NOT NULL UNIQUE,   -- dedup key; unique per message across all users
    gmail_thread_id   VARCHAR(255) NOT NULL,            -- denormalised for fast thread queries
    rfc_message_id    VARCHAR(500),                     -- value of RFC2822 Message-ID header
    in_reply_to       VARCHAR(500),                     -- value of RFC2822 In-Reply-To header
    references_header TEXT,                             -- space-separated RFC2822 References chain
    direction         VARCHAR(10)  NOT NULL CHECK (direction IN ('SENT','RECEIVED')),
    from_address      VARCHAR(255),
    to_addresses      TEXT,
    cc_addresses      TEXT,
    snippet           TEXT,                             -- Gmail API snippet (~100 chars for preview)
    sent_at           TIMESTAMP,                        -- parsed from Date header or Gmail internalDate
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_messages_gmail_msg  ON email_messages (gmail_message_id);
CREATE INDEX IF NOT EXISTS idx_email_messages_gmail_thrd ON email_messages (gmail_thread_id);
CREATE INDEX IF NOT EXISTS idx_email_messages_activity   ON email_messages (activity_id);
CREATE INDEX IF NOT EXISTS idx_email_messages_rfc        ON email_messages (rfc_message_id);
-- Timeline ordering within a thread
CREATE INDEX IF NOT EXISTS idx_email_messages_thread_time ON email_messages (thread_id, sent_at ASC);

-- ─── gmail_watch_state ────────────────────────────────────────────────────────
-- One row per CRM user. Tracks their Gmail Watch status and history cursor.
-- history_id is the last SUCCESSFULLY processed Gmail historyId.
-- Updated only after all new messages from a history batch are persisted.
CREATE TABLE IF NOT EXISTS gmail_watch_state (
    id           UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id      UUID         NOT NULL UNIQUE REFERENCES users(id),
    gmail_email  VARCHAR(255) NOT NULL,   -- the Gmail address being watched (e.g. user@company.com)
    history_id   VARCHAR(30)  NOT NULL,   -- last processed historyId (Gmail uses string int64)
    watch_expiry TIMESTAMP    NOT NULL,   -- watch expires 7 days after creation; renewed proactively
    watch_active BOOLEAN      NOT NULL DEFAULT true,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_gmail_watch_email ON gmail_watch_state (gmail_email);

-- ─── user_oauth_tokens ────────────────────────────────────────────────────────
-- Stores the most recent Google OAuth tokens per CRM user.
-- Used by the watch renewal and reconciliation schedulers.
-- SECURITY: access_token and refresh_token must NEVER appear in logs, outbox
-- payloads, or CRM event envelopes. Cloud SQL CMEK encrypts at rest.
CREATE TABLE IF NOT EXISTS user_oauth_tokens (
    id            UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id       UUID         NOT NULL UNIQUE REFERENCES users(id),
    provider      VARCHAR(20)  NOT NULL DEFAULT 'GOOGLE',
    access_token  TEXT         NOT NULL,
    refresh_token TEXT,          -- present only if access_type=offline was requested at auth time
    token_expiry  TIMESTAMP,
    scopes        TEXT,
    updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─── activities: add 3 thin lookup columns ────────────────────────────────────
-- These mirror authoritative values from email_messages for fast querying.
-- email_messages remains the single source of truth for Gmail identifiers.
ALTER TABLE activities ADD COLUMN IF NOT EXISTS gmail_message_id VARCHAR(255);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS gmail_thread_id  VARCHAR(255);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS email_direction  VARCHAR(10)
    CHECK (email_direction IN ('SENT','RECEIVED'));

CREATE INDEX IF NOT EXISTS idx_activities_gmail_msg  ON activities (gmail_message_id);
CREATE INDEX IF NOT EXISTS idx_activities_gmail_thrd ON activities (gmail_thread_id);
