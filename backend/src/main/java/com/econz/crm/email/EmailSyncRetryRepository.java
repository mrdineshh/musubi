package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface EmailSyncRetryRepository extends JpaRepository<EmailSyncRetry, UUID> {

    Optional<EmailSyncRetry> findByUserIdAndKindAndGmailMessageId(UUID userId, String kind, String gmailMessageId);

    List<EmailSyncRetry> findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByNextAttemptAt(String status, LocalDateTime now);

    long countByUserIdAndStatus(UUID userId, String status);
}
