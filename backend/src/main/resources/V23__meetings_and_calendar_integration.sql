-- ─────────────────────────────────────────────────────────────────────────────
-- V23: Meetings Feature & Google Calendar Integration — Data Model
--
-- Goals:
--   1. Extend ActivityType to include MEETING (handled by Java enum; no DB type needed).
--   2. Create meetings table as the MEETING-specific extension of activities.
--   3. Create meeting_attendees table tracking every attendee:
--        - crm_user_id  → internal CRM users (excluded from extension display).
--        - contact_id   → CRM Contacts (auto-associated to Meeting).
--        - NULL both    → unknown external attendees (listed in extension for optional add).
--   4. Create google_calendar_integration_state for per-user Calendar OAuth state.
--   5. Create google_calendar_watch_state for per-user Calendar push watch lifecycle.
--
-- All changes are ADDITIVE. No existing columns removed.
-- Idempotent: uses CREATE TABLE IF NOT EXISTS and CREATE INDEX IF NOT EXISTS.
-- Apply via Flyway. Safe to run against a live Cloud SQL instance.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── activities table constraint update ─────────────────────────────────────────
-- Ensure MEETING is allowed in activity_type column check constraint
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_activity_type_check;
ALTER TABLE activities ADD CONSTRAINT activities_activity_type_check
    CHECK (activity_type IN ('NOTE','CALL','EMAIL','TASK','MEETING'));

-- ─── meetings ─────────────────────────────────────────────────────────────────
-- One-to-one with activities.id (activity_type = 'MEETING').
-- Stores Google Calendar event data and CRM business outcome.
--
-- source:
--   CRM            – Meeting created from Econz CRM UI, pushed to Calendar.
--   GOOGLE_CALENDAR – Meeting synchronized from Google Calendar into CRM.
--
-- status (Calendar-level state, owned by Google):
--   CONFIRMED | TENTATIVE | CANCELLED
--
-- meeting_outcome (CRM business outcome, owned by CRM):
--   SCHEDULED | COMPLETED | CANCELLED | NO_SHOW | RESCHEDULED
--
-- location_type:
--   PHYSICAL | GOOGLE_MEET | PHONE | VIRTUAL_OTHER
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS meetings (
    id                  UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    activity_id         UUID         NOT NULL UNIQUE REFERENCES activities(id) ON DELETE CASCADE,

    -- Google Calendar identity (idempotency key: calendar_id + event_id)
    google_event_id     VARCHAR(255),
    google_calendar_id  VARCHAR(255),
    ical_uid            VARCHAR(255),
    organizer_email     VARCHAR(255) NOT NULL,

    -- Core meeting fields (mirrors Google Calendar event)
    title               VARCHAR(500) NOT NULL,
    description         TEXT,                     -- Shared calendar description (NOT CRM internal notes)
    start_time          TIMESTAMPTZ  NOT NULL,
    end_time            TIMESTAMPTZ  NOT NULL,
    time_zone           VARCHAR(100) NOT NULL DEFAULT 'UTC',

    -- Location
    location            VARCHAR(500),
    location_type       VARCHAR(30)  NOT NULL DEFAULT 'PHYSICAL'
                        CHECK (location_type IN ('PHYSICAL','GOOGLE_MEET','PHONE','VIRTUAL_OTHER')),
    google_meet_url     VARCHAR(500),

    -- Status (two separate concepts per spec §32)
    status              VARCHAR(20)  NOT NULL DEFAULT 'CONFIRMED'
                        CHECK (status IN ('CONFIRMED','TENTATIVE','CANCELLED')),
    meeting_outcome     VARCHAR(20)  NOT NULL DEFAULT 'SCHEDULED'
                        CHECK (meeting_outcome IN ('SCHEDULED','COMPLETED','CANCELLED','NO_SHOW','RESCHEDULED')),

    -- Recurrence & flags
    is_all_day          BOOLEAN      NOT NULL DEFAULT FALSE,
    recurrence_rule     TEXT,

    -- Source of this CRM Meeting record
    source              VARCHAR(20)  NOT NULL DEFAULT 'CRM'
                        CHECK (source IN ('CRM','GOOGLE_CALENDAR')),

    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

-- Idempotency: same Google event must never produce a duplicate CRM Meeting
CREATE UNIQUE INDEX IF NOT EXISTS uq_meetings_google_event
    ON meetings (google_calendar_id, google_event_id)
    WHERE google_event_id IS NOT NULL AND google_calendar_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_meetings_activity_id
    ON meetings (activity_id);

CREATE INDEX IF NOT EXISTS idx_meetings_google_event_id
    ON meetings (google_event_id)
    WHERE google_event_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meetings_organizer_email
    ON meetings (LOWER(organizer_email));

CREATE INDEX IF NOT EXISTS idx_meetings_start_time
    ON meetings (start_time);

CREATE INDEX IF NOT EXISTS idx_meetings_status
    ON meetings (status);

CREATE INDEX IF NOT EXISTS idx_meetings_source
    ON meetings (source);

-- ─── meeting_attendees ────────────────────────────────────────────────────────
-- Tracks every attendee for a Meeting.
--
-- Attendee resolution (mutually exclusive, at most one is set):
--   crm_user_id  IS NOT NULL → Internal CRM user (DO NOT show in Chrome extension).
--   contact_id   IS NOT NULL → Existing CRM Contact (auto-associated to Meeting).
--   BOTH NULL               → Unknown external attendee (listed in extension for optional manual add).
--
-- attendee_type:
--   REQUIRED | OPTIONAL | RESOURCE
--
-- response_status (from Google Calendar RSVP):
--   NEEDS_ACTION | ACCEPTED | DECLINED | TENTATIVE
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS meeting_attendees (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    meeting_id      UUID         NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,

    -- Normalized email (LOWER'd) – primary identity key
    email           VARCHAR(255) NOT NULL,
    display_name    VARCHAR(255),

    attendee_type   VARCHAR(20)  NOT NULL DEFAULT 'REQUIRED'
                    CHECK (attendee_type IN ('REQUIRED','OPTIONAL','RESOURCE')),
    response_status VARCHAR(20)  NOT NULL DEFAULT 'NEEDS_ACTION'
                    CHECK (response_status IN ('NEEDS_ACTION','ACCEPTED','DECLINED','TENTATIVE')),
    is_organizer    BOOLEAN      NOT NULL DEFAULT FALSE,

    -- Attendee resolution (exactly one or neither is set):
    contact_id      UUID         REFERENCES contacts(id) ON DELETE SET NULL,
    crm_user_id     UUID         REFERENCES users(id) ON DELETE SET NULL,

    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    -- One row per attendee email per meeting (idempotent sync)
    CONSTRAINT uq_meeting_attendee_email UNIQUE (meeting_id, email)
);

CREATE INDEX IF NOT EXISTS idx_meeting_attendees_meeting_id
    ON meeting_attendees (meeting_id);

CREATE INDEX IF NOT EXISTS idx_meeting_attendees_email
    ON meeting_attendees (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_meeting_attendees_contact_id
    ON meeting_attendees (contact_id)
    WHERE contact_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meeting_attendees_crm_user_id
    ON meeting_attendees (crm_user_id)
    WHERE crm_user_id IS NOT NULL;

-- Index for fast lookup of unknown external attendees (for Chrome extension listing)
CREATE INDEX IF NOT EXISTS idx_meeting_attendees_external
    ON meeting_attendees (meeting_id)
    WHERE contact_id IS NULL AND crm_user_id IS NULL;

-- ─── google_calendar_integration_state ───────────────────────────────────────
-- Per-user Google Calendar OAuth connection health and sync state.
-- Mirrors the design of gmail_integration_state (V22).
--
-- integration_status:
--   CONNECTED         – active, valid OAuth scopes confirmed.
--   REAUTH_REQUIRED   – credentials expired or revoked; user must re-authorize.
--   DISCONNECTED      – user deliberately disconnected.
--   SCOPE_INCOMPLETE  – connected but required Calendar scopes missing.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS google_calendar_integration_state (
    id                  UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id             UUID         NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    calendar_id         VARCHAR(255) NOT NULL DEFAULT 'primary',
    calendar_email      VARCHAR(255) NOT NULL,
    integration_status  VARCHAR(30)  NOT NULL DEFAULT 'CONNECTED'
                        CHECK (integration_status IN ('CONNECTED','REAUTH_REQUIRED','DISCONNECTED','SCOPE_INCOMPLETE')),
    granted_scopes      TEXT,
    next_sync_token     VARCHAR(1000),
    last_successful_sync TIMESTAMPTZ,
    last_error_message  TEXT,
    connected_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gcal_integration_state_user
    ON google_calendar_integration_state (user_id);

CREATE INDEX IF NOT EXISTS idx_gcal_integration_state_status
    ON google_calendar_integration_state (integration_status);

-- ─── google_calendar_watch_state ─────────────────────────────────────────────
-- Per-user Google Calendar events.watch() channel lifecycle.
-- Channels expire (max 30 days); the CalendarWatchRenewalScheduler renews them.
-- Mirrors the design of gmail_watch_state.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS google_calendar_watch_state (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID         NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    calendar_id     VARCHAR(255) NOT NULL DEFAULT 'primary',
    channel_id      VARCHAR(255) NOT NULL,   -- UUID sent to Google as channel identifier
    resource_id     VARCHAR(255),            -- Google's resource_id returned after watch creation
    token           VARCHAR(500),            -- Verification token sent back by Google on push
    watch_expiry    TIMESTAMPTZ  NOT NULL,
    watch_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gcal_watch_state_user
    ON google_calendar_watch_state (user_id);

CREATE INDEX IF NOT EXISTS idx_gcal_watch_state_expiry
    ON google_calendar_watch_state (watch_expiry)
    WHERE watch_active = TRUE;

-- ─── Summary of changes ───────────────────────────────────────────────────────
-- meetings                           NEW TABLE (22 columns + PK/FK + indexes)
-- meeting_attendees                  NEW TABLE (10 columns + PK/FK + indexes)
-- google_calendar_integration_state  NEW TABLE (10 columns + PK/FK + indexes)
-- google_calendar_watch_state        NEW TABLE (9 columns + PK/FK + indexes)
-- No existing tables modified.
-- ─────────────────────────────────────────────────────────────────────────────
