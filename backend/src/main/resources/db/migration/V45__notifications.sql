-- =============================================================================
-- V45: In-app notifications
--
--   notifications             - one row per notification, per recipient
--   notification_preferences  - a user's opt-outs; no row means the type is on
--
-- dedupe_key lets a repeating job (meeting reminders) insert the same notification only once per user.
-- Additive only: no existing table is touched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS notifications (
    id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(40)   NOT NULL,
    module      VARCHAR(20)   NOT NULL,
    title       VARCHAR(255)  NOT NULL,
    message     VARCHAR(1000) NOT NULL,
    priority    VARCHAR(10)   NOT NULL DEFAULT 'NORMAL',
    record_id   UUID,
    record_label VARCHAR(255),
    link_url    VARCHAR(500),
    actor_name  VARCHAR(255),
    dedupe_key  VARCHAR(200),
    read_at     TIMESTAMP,
    created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread  ON notifications (user_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type    VARCHAR(40) NOT NULL,
    enabled BOOLEAN     NOT NULL,
    PRIMARY KEY (user_id, type)
);
