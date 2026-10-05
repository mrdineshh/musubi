package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Repository for {@link EmailThread}.
 *
 * V3: The CRM thread UUID is the authoritative identity; gmail_thread_id
 * is a provider identifier used for synchronization lookups only.
 */
@Repository
public interface EmailThreadRepository extends JpaRepository<EmailThread, UUID> {

    // ── Provider ID lookups (sync / dedup) ────────────────────────────────────

    /** Find by Gmail's thread ID — used for inbound sync and webhook dedup. */
    Optional<EmailThread> findByGmailThreadId(String gmailThreadId);

    /** Check whether a Gmail thread ID is already tracked in CRM. */
    boolean existsByGmailThreadId(String gmailThreadId);

    // ── User / initiator queries ───────────────────────────────────────────────

    /** All threads initiated by a CRM user that have a Gmail thread ID assigned. */
    List<EmailThread> findByInitiatedByIdAndGmailThreadIdIsNotNull(UUID userId);

    /** All threads for a given initiating user (used by reconciliation). */
    List<EmailThread> findByInitiatedById(UUID userId);

    // ── V3: Contact-based lookup ───────────────────────────────────────────────

    /**
     * Find all ACTIVE threads for a Contact via the primary_contact_id FK.
     * Fast path for Contact activity timeline rendering.
     */
    List<EmailThread> findByPrimaryContactIdAndStatus(UUID primaryContactId, EmailThreadStatus status);

    /**
     * Find all threads (any status) for a Contact via primary_contact_id.
     * Used by ownership-transfer history queries.
     */
    List<EmailThread> findByPrimaryContactId(UUID primaryContactId);

    // ── V3: Status-based queries ───────────────────────────────────────────────

    /**
     * All ACTIVE threads — used by monitoring and reconciliation.
     * Returns threads regardless of initiating user.
     */
    List<EmailThread> findByStatus(EmailThreadStatus status);

    // ── V3: Association-based lookup ───────────────────────────────────────────

    /**
     * Find all threads associated to a given CRM record (any object type)
     * via the email_thread_associations join table.
     * Used when rendering email threads on a Contact/Company/Deal page.
     */
    @Query("""
        SELECT DISTINCT et FROM EmailThread et
        JOIN EmailThreadAssociation eta ON eta.thread.id = et.id
        WHERE eta.recordId = :recordId
          AND eta.objectType = :objectType
          AND et.status = 'ACTIVE'
        ORDER BY et.lastMessageAt DESC NULLS LAST
        """)
    List<EmailThread> findActiveByAssociation(
        @Param("recordId") UUID recordId,
        @Param("objectType") String objectType
    );
}
