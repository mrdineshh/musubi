package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface EmailThreadMailboxRepository extends JpaRepository<EmailThreadMailbox, UUID> {

    Optional<EmailThreadMailbox> findByUserIdAndGmailThreadId(UUID userId, String gmailThreadId);

    List<EmailThreadMailbox> findByThreadId(UUID threadId);

    List<EmailThreadMailbox> findByThreadIdAndUserId(UUID threadId, UUID userId);

    List<EmailThreadMailbox> findByUserId(UUID userId);

    /** Any user's reference for a Gmail thread ID. */
    Optional<EmailThreadMailbox> findFirstByGmailThreadId(String gmailThreadId);
}
