package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmailThreadRepository extends JpaRepository<EmailThread, UUID> {

    Optional<EmailThread> findByGmailThreadId(String gmailThreadId);

    List<EmailThread> findByInitiatedByIdAndGmailThreadIdIsNotNull(UUID userId);

    // Used by reconciliation scheduler: all threads for a given user
    List<EmailThread> findByInitiatedById(UUID userId);
}
