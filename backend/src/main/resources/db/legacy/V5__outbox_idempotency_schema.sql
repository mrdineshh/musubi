-- ─────────────────────────────────────────────────────────────────────────────
-- V5: Transactional Outbox + Processed Events (Idempotency)
-- Phase 6 of Econz CRM V2.
-- All changes are ADDITIVE. Existing tables are NOT modified.
-- Apply manually to Cloud SQL (consistent with V2–V4 approach).
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── Transactional Outbox ─────────────────────────────────────────────────────
-- Stores events that must be published to Pub/Sub.
-- Each event is written atomically with the business operation that produced it.
-- The OutboxPublisher reads PENDING events and publishes them asynchronously.
CREATE TABLE IF NOT EXISTS outbox_events (
    id             UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id       UUID         NOT NULL UNIQUE,          -- stable across retries; matches CrmEventEnvelope.eventId
    event_type     VARCHAR(80)  NOT NULL,                  -- e.g. COMPANY_CREATED
    aggregate_type VARCHAR(50)  NOT NULL,                  -- e.g. COMPANY
    aggregate_id   UUID         NOT NULL,
    payload        JSONB        NOT NULL,                  -- full CrmEventEnvelope JSON
    status         VARCHAR(20)  NOT NULL DEFAULT 'PENDING' -- PENDING | PUBLISHED | FAILED | DEAD
                   CHECK (status IN ('PENDING','PUBLISHED','FAILED','DEAD')),
    attempts       INT          NOT NULL DEFAULT 0,
    available_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at   TIMESTAMP,
    last_error     TEXT,
    created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Publisher poll: find PENDING events ready to publish, ordered by oldest first
CREATE INDEX IF NOT EXISTS idx_outbox_poll
    ON outbox_events (status, available_at)
    WHERE status = 'PENDING';

-- Lookup by aggregate for debugging / admin queries
CREATE INDEX IF NOT EXISTS idx_outbox_aggregate
    ON outbox_events (aggregate_type, aggregate_id);

-- ─── Processed Events (Idempotency) ──────────────────────────────────────────
-- Tracks which events each worker/consumer has already processed.
-- Prevents duplicate processing when Pub/Sub delivers the same message twice
-- (at-least-once delivery guarantee).
CREATE TABLE IF NOT EXISTS processed_events (
    id            UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id      UUID         NOT NULL,
    consumer_name VARCHAR(100) NOT NULL,
    processed_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- Core idempotency guarantee: one row per (event, consumer) pair
    CONSTRAINT uq_processed_event UNIQUE (event_id, consumer_name)
);

-- Fast existence check on the hot idempotency path
CREATE INDEX IF NOT EXISTS idx_processed_events_lookup
    ON processed_events (event_id, consumer_name);
