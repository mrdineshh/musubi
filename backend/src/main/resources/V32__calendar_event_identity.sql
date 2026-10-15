-- V32: Calendar - one CRM meeting per real event, across every user's calendar (Stage 4).
--
-- * meetings.event_key: the identity of the real event. iCalUID (the same in every attendee's calendar, whatever
--   their domain) - for an occurrence of a recurring event iCalUID + "|" + the occurrence's original start.
--   Falls back to calendar|eventId when Google gives no iCalUID.
-- * meeting_event_refs: this user's own calendar-event id for a meeting. Event ids are not guaranteed to match across
--   calendars (they usually differ across domains), so lookups by the id the user sees go through here.
-- * google_calendar_integration_state.sync_lock_until: lease used as a cross-instance lock, replacing an in-memory lock.

ALTER TABLE meetings ADD COLUMN IF NOT EXISTS event_key VARCHAR(700);
ALTER TABLE meetings ADD COLUMN IF NOT EXISTS recurring_event_id VARCHAR(255);

-- Backfill: the first meeting per key gets it; any older duplicate stays NULL so the unique index can always be built.
UPDATE meetings m SET event_key = k.key
FROM (
    SELECT id,
           COALESCE(NULLIF(ical_uid, ''), google_calendar_id || '|' || google_event_id) AS key,
           ROW_NUMBER() OVER (
               PARTITION BY COALESCE(NULLIF(ical_uid, ''), google_calendar_id || '|' || google_event_id)
               ORDER BY created_at) AS rn
    FROM meetings
    WHERE event_key IS NULL
      AND (NULLIF(ical_uid, '') IS NOT NULL OR (google_calendar_id IS NOT NULL AND google_event_id IS NOT NULL))
) k
WHERE m.id = k.id AND k.rn = 1
  AND NOT EXISTS (SELECT 1 FROM meetings x WHERE x.event_key = k.key);

CREATE UNIQUE INDEX IF NOT EXISTS uq_meetings_event_key ON meetings (event_key) WHERE event_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS meeting_event_refs (
    id                 UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    meeting_id         UUID         NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id            UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    google_calendar_id VARCHAR(255) NOT NULL,
    google_event_id    VARCHAR(255) NOT NULL,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_meeting_event_ref UNIQUE (user_id, google_event_id)
);

CREATE INDEX IF NOT EXISTS idx_meeting_event_refs_meeting ON meeting_event_refs (meeting_id);

-- One reference per existing meeting for the user who synced it (best effort from the data we have).
INSERT INTO meeting_event_refs (meeting_id, user_id, google_calendar_id, google_event_id)
SELECT m.id, a.created_by, m.google_calendar_id, m.google_event_id
FROM meetings m
JOIN activities a ON a.id = m.activity_id
WHERE m.google_event_id IS NOT NULL AND m.google_calendar_id IS NOT NULL AND a.created_by IS NOT NULL
ON CONFLICT DO NOTHING;

ALTER TABLE google_calendar_integration_state ADD COLUMN IF NOT EXISTS sync_lock_until TIMESTAMPTZ;
