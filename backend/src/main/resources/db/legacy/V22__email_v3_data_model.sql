-- ─────────────────────────────────────────────────────────────────────────────
-- V22: Email Integration V3 — Data Model Evolution
-- Per Econz_CRM_Email_Integration_V3_Technical_Specification.docx §6
--
-- Goals:
--   1. Make email_threads CRM-UUID authoritative, not Gmail-thread-ID bound.
--   2. Expand email_messages with sync/deletion/content/attachment fields.
--   3. Expand email_messages with bcc_addresses and body columns.
--   4. Add gmail_integration_state for user-level Gmail connection tracking.
--   5. Add required indexes and uniqueness constraints.
--   6. Backfill existing rows safely (all ALTER ADD with defaults / nullable).
--
-- All changes are ADDITIVE. No existing columns are removed or renamed.
-- Apply via Flyway. Safe to run against a live Cloud SQL instance.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── email_threads: V3 evolution ─────────────────────────────────────────────
-- The CRM thread UUID (id) was already the PK and is already authoritative.
-- We now add:
--   • primary_contact_id  – fast FK to the initial Contact, authoritative
--                           association still lives in email_thread_associations.
--   • status              – ACTIVE | DELETED | SYNC_ERROR lifecycle state.
-- The existing gmail_thread_id column is retained as a provider identifier.

ALTER TABLE email_threads
    ADD COLUMN IF NOT EXISTS primary_contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL;

ALTER TABLE email_threads
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE','DELETED','SYNC_ERROR'));

-- Backfill: existing threads are implicitly ACTIVE (default applied above).

CREATE INDEX IF NOT EXISTS idx_email_threads_primary_contact
    ON email_threads (primary_contact_id);

CREATE INDEX IF NOT EXISTS idx_email_threads_status
    ON email_threads (status);

-- ─── email_messages: V3 expansion ────────────────────────────────────────────
-- New sync/lifecycle fields:
--   • gmail_history_id    – sync cursor context from Gmail history API.
--   • message_state       – ACTIVE | DELETED | SYNC_PENDING | SYNC_ERROR.
--   • web_source          – CRM | GMAIL_EXTENSION | GMAIL_SYNC.
--   • deleted_at          – timestamp when Gmail deletion was detected.
--
-- New content/fidelity fields (spec §6.3 and §12.2):
--   • bcc_addresses       – BCC recipients (TEXT, mirrors to/cc pattern).
--   • body_html           – full HTML body from Gmail API for faithful rendering.
--   • body_text           – plain-text fallback body.
--   • raw_headers         – JSON of key RFC/Gmail headers for protocol fidelity.
--   • attachment_metadata – JSON array of Gmail attachment descriptors
--                           (id, name, mimeType, size) — no blob stored yet.

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS gmail_history_id  VARCHAR(30);

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS message_state     VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (message_state IN ('ACTIVE','DELETED','SYNC_PENDING','SYNC_ERROR'));

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS web_source        VARCHAR(20) NOT NULL DEFAULT 'CRM'
        CHECK (web_source IN ('CRM','GMAIL_EXTENSION','GMAIL_SYNC'));

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS deleted_at        TIMESTAMP;

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS bcc_addresses     TEXT;

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS body_html         TEXT;

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS body_text         TEXT;

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS raw_headers       TEXT;   -- JSON object

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS attachment_metadata TEXT; -- JSON array

-- Backfill message_state and web_source:
-- Existing SENT messages came from CRM, existing RECEIVED came from GMAIL_SYNC path.
-- message_state defaults ACTIVE via column default (already applied above).
UPDATE email_messages SET web_source = 'CRM'        WHERE direction = 'SENT'     AND web_source = 'CRM';
UPDATE email_messages SET web_source = 'GMAIL_SYNC' WHERE direction = 'RECEIVED' AND web_source = 'CRM';

-- Index: state-based queries (e.g. find all SYNC_PENDING messages)
CREATE INDEX IF NOT EXISTS idx_email_messages_state
    ON email_messages (message_state);

-- Index: deletion sync — find deleted messages quickly
CREATE INDEX IF NOT EXISTS idx_email_messages_deleted_at
    ON email_messages (deleted_at)
    WHERE deleted_at IS NOT NULL;

-- ─── gmail_integration_state ──────────────────────────────────────────────────
-- User-level Gmail connection and permission tracking (spec §6.4).
-- One row per CRM user, created when the user first connects Gmail in V3.
-- Not coupled to gmail_watch_state (which tracks push-notification watches).
--
-- integration_status values:
--   CONNECTED        – active, valid OAuth scopes confirmed.
--   DISCONNECTED     – user revoked or removed integration.
--   SCOPE_INCOMPLETE – connected but required Gmail scopes missing.
--   ERROR            – last health-check failed, requires re-auth.

CREATE TABLE IF NOT EXISTS gmail_integration_state (
    id                    UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id               UUID         NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    gmail_address         VARCHAR(255) NOT NULL,   -- connected Gmail address
    integration_status    VARCHAR(30)  NOT NULL DEFAULT 'CONNECTED'
                          CHECK (integration_status IN ('CONNECTED','DISCONNECTED','SCOPE_INCOMPLETE','ERROR')),
    granted_scopes        TEXT,                    -- space-separated OAuth scopes confirmed at connect time
    last_successful_sync  TIMESTAMP,               -- last time sync/check completed without error
    last_error_message    TEXT,                    -- human-readable error from last failed sync
    connected_at          TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_gmail_integration_state_user
    ON gmail_integration_state (user_id);

CREATE INDEX IF NOT EXISTS idx_gmail_integration_state_gmail_address
    ON gmail_integration_state (gmail_address);

CREATE INDEX IF NOT EXISTS idx_gmail_integration_state_status
    ON gmail_integration_state (integration_status);

-- ─── Summary of changes ───────────────────────────────────────────────────────
-- email_threads     +2 columns  (primary_contact_id, status)
-- email_messages    +9 columns  (gmail_history_id, message_state, web_source,
--                                deleted_at, bcc_addresses, body_html, body_text,
--                                raw_headers, attachment_metadata)
-- gmail_integration_state  NEW TABLE (8 columns + PK/FK)
-- No columns removed. No existing constraints modified.
-- ─────────────────────────────────────────────────────────────────────────────
