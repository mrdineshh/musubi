-- V30: Mailbox references for email messages and threads (Stage 2).
--
-- Gmail message/thread IDs are per MAILBOX: the same email has a different Gmail ID in every
-- recipient's account. The CRM therefore keeps ONE message / ONE thread per real email
-- (identified by the RFC Message-ID) and records, per CRM user, which Gmail IDs that message /
-- thread has in that user's mailbox. email_messages.gmail_message_id / email_threads.gmail_thread_id
-- remain the "first seen" IDs for backward compatibility.
--
-- Purely additive.

CREATE TABLE IF NOT EXISTS email_message_mailboxes (
    id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id       UUID         NOT NULL REFERENCES email_messages(id) ON DELETE CASCADE,
    user_id          UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gmail_message_id VARCHAR(255) NOT NULL,
    gmail_thread_id  VARCHAR(255) NOT NULL,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_email_msg_mailbox_user_gmail UNIQUE (user_id, gmail_message_id),
    CONSTRAINT uq_email_msg_mailbox_msg_user   UNIQUE (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_email_msg_mailbox_message ON email_message_mailboxes (message_id);
CREATE INDEX IF NOT EXISTS idx_email_msg_mailbox_user_thread ON email_message_mailboxes (user_id, gmail_thread_id);

CREATE TABLE IF NOT EXISTS email_thread_mailboxes (
    id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id       UUID         NOT NULL REFERENCES email_threads(id) ON DELETE CASCADE,
    user_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gmail_thread_id VARCHAR(255) NOT NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_email_thread_mailbox_user_gmail UNIQUE (user_id, gmail_thread_id)
);

CREATE INDEX IF NOT EXISTS idx_email_thread_mailbox_thread ON email_thread_mailboxes (thread_id);

-- Backfill from existing data: until now every message/thread belonged to the mailbox of the user who initiated the thread.
INSERT INTO email_thread_mailboxes (thread_id, user_id, gmail_thread_id)
SELECT t.id, t.initiated_by, t.gmail_thread_id
FROM email_threads t
WHERE t.initiated_by IS NOT NULL AND t.gmail_thread_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO email_message_mailboxes (message_id, user_id, gmail_message_id, gmail_thread_id)
SELECT m.id, t.initiated_by, m.gmail_message_id, m.gmail_thread_id
FROM email_messages m
JOIN email_threads t ON t.id = m.thread_id
WHERE t.initiated_by IS NOT NULL
ON CONFLICT DO NOTHING;
