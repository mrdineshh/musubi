-- ─────────────────────────────────────────────────────────────────────────────
-- V24: Strengthen Google Calendar Synchronization State & Observability (Phase 2)
--
-- Goals:
--   1. Strengthen google_calendar_integration_state with sync lifecycle timestamps:
--        - last_sync_started_at
--        - last_sync_completed_at
--        - last_sync_error_at
--        - last_full_sync_at
--   2. Strengthen google_calendar_watch_state with push lifecycle & observability:
--        - watch_status (ACTIVE, EXPIRING, EXPIRED, FAILED, STOPPED)
--        - last_notification_received_at
--        - last_notification_processed_at
--   3. Create calendar_sync_jobs table for operational tracking of sync executions.
--
-- All changes are ADDITIVE. No existing columns or tables removed.
-- Idempotent: uses ALTER TABLE ... ADD COLUMN IF NOT EXISTS, CREATE TABLE IF NOT EXISTS.
-- Apply via Flyway. Safe to run against live PostgreSQL / Cloud SQL instances.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. Strengthen google_calendar_integration_state ────────────────────────
ALTER TABLE google_calendar_integration_state
    ADD COLUMN IF NOT EXISTS last_sync_started_at   TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_sync_completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_sync_error_at     TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_full_sync_at      TIMESTAMPTZ;

-- ─── 2. Strengthen google_calendar_watch_state ──────────────────────────────
ALTER TABLE google_calendar_watch_state
    ADD COLUMN IF NOT EXISTS watch_status                 VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (watch_status IN ('ACTIVE','EXPIRING','EXPIRED','FAILED','STOPPED')),
    ADD COLUMN IF NOT EXISTS last_notification_received_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_notification_processed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_gcal_watch_state_status
    ON google_calendar_watch_state (watch_status);

-- ─── 3. calendar_sync_jobs ──────────────────────────────────────────────────
-- Operational tracking table for Calendar sync executions.
-- Tracks trigger source, run status, event counts, duration, retries, and errors.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS calendar_sync_jobs (
    id                  UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id             UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    calendar_id         VARCHAR(255) NOT NULL DEFAULT 'primary',

    -- Trigger type
    trigger_type        VARCHAR(30)  NOT NULL DEFAULT 'MANUAL'
                        CHECK (trigger_type IN ('WEBHOOK','MANUAL','INITIAL_SYNC','RECONNECT','RECOVERY')),

    -- Job status
    status              VARCHAR(20)  NOT NULL DEFAULT 'RUNNING'
                        CHECK (status IN ('RUNNING','COMPLETED','FAILED')),

    -- Timestamps
    started_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completed_at        TIMESTAMPTZ,

    -- Event metrics
    events_processed    INT          NOT NULL DEFAULT 0,
    events_created      INT          NOT NULL DEFAULT 0,
    events_updated      INT          NOT NULL DEFAULT 0,
    events_cancelled    INT          NOT NULL DEFAULT 0,

    -- Retries and error tracking
    retry_count         INT          NOT NULL DEFAULT 0,
    error_message       TEXT,

    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calendar_sync_jobs_user_started
    ON calendar_sync_jobs (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_calendar_sync_jobs_status
    ON calendar_sync_jobs (status);

CREATE INDEX IF NOT EXISTS idx_calendar_sync_jobs_trigger
    ON calendar_sync_jobs (trigger_type);
