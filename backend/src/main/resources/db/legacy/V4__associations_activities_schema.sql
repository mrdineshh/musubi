-- ─────────────────────────────────────────────────────────────────────────────
-- V4: Generalized Associations + Activities
-- Phase 3 of Econz CRM V2.
-- All changes are ADDITIVE. Existing tables are not modified.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── Generalized Associations ─────────────────────────────────────────────────
-- Stores directed relationships between any two CRM objects.
-- object_type values: COMPANY, CONTACT, DEAL, ACTIVITY
-- association_type examples: CONTACT_TO_COMPANY, ACTIVITY_TO_DEAL, etc.
-- The existing deal_contacts table is NOT replaced by this table.
CREATE TABLE IF NOT EXISTS associations (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    from_object_type VARCHAR(20)  NOT NULL,
    from_record_id   UUID         NOT NULL,
    to_object_type   VARCHAR(20)  NOT NULL,
    to_record_id     UUID         NOT NULL,
    association_type VARCHAR(50)  NOT NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT uq_association
        UNIQUE (from_object_type, from_record_id, to_object_type, to_record_id, association_type)
);

-- ─── Activities ───────────────────────────────────────────────────────────────
-- One unified table for all CRM interaction types: NOTE, CALL, EMAIL, TASK.
-- Type-specific fields are nullable; only relevant fields are populated per type.
-- Every activity MUST have at least one association (enforced in service layer).
CREATE TABLE IF NOT EXISTS activities (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    activity_type    VARCHAR(10)  NOT NULL CHECK (activity_type IN ('NOTE','CALL','EMAIL','TASK')),
    subject          VARCHAR(500),
    body             TEXT,
    activity_date    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by       UUID         REFERENCES users(id),
    updated_by       UUID         REFERENCES users(id),

    -- TASK fields
    status           VARCHAR(50),   -- e.g. OPEN, COMPLETED, DEFERRED
    priority         VARCHAR(20),   -- e.g. HIGH, MEDIUM, LOW

    -- CALL fields
    duration_seconds INTEGER,
    outcome          VARCHAR(100),  -- e.g. CONNECTED, NO_ANSWER, VOICEMAIL
    direction        VARCHAR(10),   -- INBOUND or OUTBOUND

    -- EMAIL fields (log only in Phase 3; no Gmail sending yet)
    email_from       VARCHAR(255),
    email_to         TEXT,
    email_cc         TEXT,
    email_bcc        TEXT,

    -- Flexible metadata for future extension
    metadata         JSONB
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

-- Activity timeline: ordered lookup by type
CREATE INDEX IF NOT EXISTS idx_activities_type
    ON activities (activity_type);

-- Activity timeline ordering
CREATE INDEX IF NOT EXISTS idx_activities_date
    ON activities (activity_date DESC, created_at DESC);

-- Creator lookup
CREATE INDEX IF NOT EXISTS idx_activities_created_by
    ON activities (created_by);

-- Association lookup from a record (e.g. all associations FROM a given company)
CREATE INDEX IF NOT EXISTS idx_associations_from
    ON associations (from_object_type, from_record_id);

-- Association lookup to a record (e.g. all associations TO a given contact)
CREATE INDEX IF NOT EXISTS idx_associations_to
    ON associations (to_object_type, to_record_id);

-- Fast lookup of all associations for a given activity (always from_object_type=ACTIVITY)
CREATE INDEX IF NOT EXISTS idx_associations_activity
    ON associations (from_record_id)
    WHERE from_object_type = 'ACTIVITY';
