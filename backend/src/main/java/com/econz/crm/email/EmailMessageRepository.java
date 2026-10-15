package com.econz.crm.email;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Repository for {@link EmailMessage}.
 *
 * gmail_message_id is the primary provider-level deduplication key.
 * The CRM message UUID is the authoritative internal identity.
 */
@Repository
public interface EmailMessageRepository extends JpaRepository<EmailMessage, UUID> {

    // ── Deduplication (required before any inbound or outbound persist) ────────

    /** True if a Gmail message ID has already been persisted in CRM. */
    boolean existsByGmailMessageId(String gmailMessageId);

    /** Find by Gmail message ID — returns the CRM message if already tracked. */
    Optional<EmailMessage> findByGmailMessageId(String gmailMessageId);

    /** Find by Activity ID — maps CRM EMAIL Activity directly to authoritative EmailMessage */
    Optional<EmailMessage> findByActivityId(UUID activityId);

    // ── Thread-level queries ───────────────────────────────────────────────────

    /**
     * All messages in a Gmail thread ordered chronologically.
     * Used for reply header construction (RFC References chain) and UI rendering.
     */
    List<EmailMessage> findByGmailThreadIdOrderBySentAtAsc(String gmailThreadId);

    /**
     * All messages in a CRM thread ordered chronologically.
     * Preferred over gmail_thread_id for CRM-authoritative thread views.
     */
    List<EmailMessage> findByThreadIdOrderBySentAtAsc(UUID threadId);

    /** All messages in a CRM thread — used by reconciliation. */
    List<EmailMessage> findByThreadId(UUID threadId);

    // ── V3: State-based queries ────────────────────────────────────────────────

    /**
     * Find all messages in a CRM thread that are in a given state.
     * Example use: find SYNC_PENDING messages for retry.
     */
    List<EmailMessage> findByThreadIdAndMessageState(UUID threadId, MessageState messageState);

    /**
     * Find all messages globally that are in a given state.
     * Used by the reconciliation scheduler to recover SYNC_PENDING/SYNC_ERROR messages.
     */
    List<EmailMessage> findByMessageState(MessageState messageState);

    /**
     * Find ACTIVE messages in a CRM thread — excludes DELETED messages.
     * Used for UI thread rendering.
     */
    @Query("""
        SELECT m FROM EmailMessage m
        WHERE m.thread.id = :threadId
          AND m.messageState = 'ACTIVE'
        ORDER BY m.sentAt ASC NULLS LAST
        """)
    List<EmailMessage> findActiveByThreadId(@Param("threadId") UUID threadId);

    /**
     * Find the most recent message in a CRM thread.
     * Used for lastMessageAt updates and thread previews.
     */
    @Query("""
        SELECT m FROM EmailMessage m
        WHERE m.thread.id = :threadId
          AND m.messageState = 'ACTIVE'
        ORDER BY m.sentAt DESC NULLS LAST
        LIMIT 1
        """)
    Optional<EmailMessage> findLatestActiveByThreadId(@Param("threadId") UUID threadId);

    // ── V3: Source-based queries ───────────────────────────────────────────────

    /**
     * Find messages for a thread that came from a specific source.
     * Used for audit and dedup checks during extension Store in CRM.
     */
    List<EmailMessage> findByThreadIdAndWebSource(UUID threadId, WebSource webSource);

    /**
     * Find the first message in a thread that has the given gmailMessageId.
     *
     * Used by the fallback-stub merge path in ExtensionService: when the
     * extension fires auto-sync before Gmail's DOM finishes loading, the
     * message ID is not yet available and gmailThreadId is used as a fallback.
     * When a second sync arrives with the real gmailMessageId we look up the
     * orphaned stub (whose gmailMessageId == gmailThreadId) and update it
     * in-place rather than creating a duplicate record.
     */
    Optional<EmailMessage> findFirstByThread_IdAndGmailMessageId(UUID threadId, String gmailMessageId);

    // ── Cross-mailbox identity: the RFC 5322 Message-ID is the same in every recipient's mailbox ───────────

    /** The CRM message for a real email, identified by its (normalised) RFC Message-ID. */
    Optional<EmailMessage> findFirstByRfcMessageId(String rfcMessageId);

    /** CRM messages whose RFC Message-ID is one of the given ids (used to find the thread of a reply). */
    List<EmailMessage> findByRfcMessageIdIn(java.util.Collection<String> rfcMessageIds);
}
