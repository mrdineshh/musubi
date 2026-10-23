-- Migration V26: Make activity_id nullable on email_messages
-- Allows detaching activity before deletion during Gmail message deletion sync

ALTER TABLE email_messages ALTER COLUMN activity_id DROP NOT NULL;
