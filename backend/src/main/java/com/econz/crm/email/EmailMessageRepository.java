package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmailMessageRepository extends JpaRepository<EmailMessage, UUID> {

    /** Primary dedup check before processing any inbound or outbound message. */
    boolean existsByGmailMessageId(String gmailMessageId);

    Optional<EmailMessage> findByGmailMessageId(String gmailMessageId);

    /** All messages in a thread ordered chronologically — used for reply header construction and UI. */
    List<EmailMessage> findByGmailThreadIdOrderBySentAtAsc(String gmailThreadId);

    /** Used by reconciliation to find which message IDs are already tracked in a thread. */
    List<EmailMessage> findByThreadId(UUID threadId);
}
