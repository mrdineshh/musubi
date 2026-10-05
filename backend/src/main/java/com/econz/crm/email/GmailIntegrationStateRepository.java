package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

/**
 * Repository for {@link GmailIntegrationState}.
 *
 * One row per CRM user; look up by user ID or connected Gmail address.
 */
@Repository
public interface GmailIntegrationStateRepository extends JpaRepository<GmailIntegrationState, UUID> {

    /** Find by CRM user ID. Returns empty if the user has not connected Gmail. */
    Optional<GmailIntegrationState> findByUserId(UUID userId);

    /** Find by the connected Gmail email address. Useful for inbound routing lookups. */
    Optional<GmailIntegrationState> findByGmailAddress(String gmailAddress);

    /** Check whether a CRM user has any Gmail integration record (connected or not). */
    boolean existsByUserId(UUID userId);
}
