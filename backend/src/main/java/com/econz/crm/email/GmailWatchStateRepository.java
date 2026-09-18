package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GmailWatchStateRepository extends JpaRepository<GmailWatchState, UUID> {

    Optional<GmailWatchState> findByUserId(UUID userId);

    /** Used by webhook: map gmail push notification email → CRM user. */
    Optional<GmailWatchState> findByGmailEmail(String gmailEmail);

    /** Used by renewal scheduler: find all active watches. */
    List<GmailWatchState> findByWatchActiveTrue();
}
