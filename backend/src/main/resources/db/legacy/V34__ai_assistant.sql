-- =============================================================================
-- V34: AI Assistant conversation history
--
--   1. ai_conversations — one row per chat thread, owned by exactly one user
--   2. ai_messages      — ordered messages of a thread; `blocks` holds the structured
--                         parts of an assistant reply (cards, metrics, charts, actions, sources)
--
-- Security: a conversation is only ever readable by its owner (enforced in the service layer).
-- =============================================================================

CREATE TABLE IF NOT EXISTS ai_conversations (
    id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       VARCHAR(200) NOT NULL DEFAULT 'New chat',
    archived    BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_updated
    ON ai_conversations (user_id, archived, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_messages (
    id                UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id   UUID        NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    role              VARCHAR(20) NOT NULL CHECK (role IN ('user','assistant')),
    content           TEXT        NOT NULL,
    blocks            JSONB,
    model             VARCHAR(100),
    prompt_tokens     INTEGER,
    completion_tokens INTEGER,
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_created
    ON ai_messages (conversation_id, created_at);
