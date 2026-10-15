package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface EmailMessageMailboxRepository extends JpaRepository<EmailMessageMailbox, UUID> {

    /** The reference a user's mailbox has for a Gmail message ID (null-safe lookup for dedup). */
    Optional<EmailMessageMailbox> findByUserIdAndGmailMessageId(UUID userId, String gmailMessageId);

    List<EmailMessageMailbox> findByMessageId(UUID messageId);

    boolean existsByMessageIdAndUserId(UUID messageId, UUID userId);

    long countByMessageId(UUID messageId);

    /** All references a user has for messages of a CRM thread. */
    @Query("SELECT r FROM EmailMessageMailbox r WHERE r.user.id = :userId AND r.message.thread.id = :threadId")
    List<EmailMessageMailbox> findByUserAndThread(@Param("userId") UUID userId, @Param("threadId") UUID threadId);

    /** Any user's reference for a Gmail message ID (Gmail IDs are practically unique across mailboxes). */
    Optional<EmailMessageMailbox> findFirstByGmailMessageId(String gmailMessageId);
}
