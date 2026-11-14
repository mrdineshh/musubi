-- Live updates: a short-lived feed of "this record changed" notes. Open pages poll it and reload what changed,
-- so one user's edit (or an email the system logged) shows up for everyone without a page refresh.
-- Rows carry only the record's type and id, never its data; the page then reads the record through the normal
-- access-checked API. Rows older than a day are deleted by the poll endpoint.
CREATE TABLE IF NOT EXISTS record_changes (
    id          BIGSERIAL     PRIMARY KEY,
    object_type VARCHAR(20)   NOT NULL,
    record_id   UUID          NOT NULL,
    kind        VARCHAR(20)   NOT NULL,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_record_changes_created_at ON record_changes (created_at);
