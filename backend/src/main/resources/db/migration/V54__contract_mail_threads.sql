-- The Gmail conversations the signing process started, per sender. Contract emails carry the signing link and the code,
-- so the mail sync must never copy them (or the replies that quote them) onto a contact's timeline.
CREATE TABLE IF NOT EXISTS contract_mail_threads (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gmail_thread_id VARCHAR(100) NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_contract_mail_thread UNIQUE (user_id, gmail_thread_id)
);
