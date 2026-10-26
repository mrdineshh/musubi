package com.econz.crm.campaign;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CampaignSendRepository extends JpaRepository<CampaignSend, UUID> {

    @EntityGraph(attributePaths = {"campaign", "campaignEmail", "campaignEmail.sender", "contact", "contact.company", "sender"})
    Optional<CampaignSend> findDetailedById(UUID id);

    @EntityGraph(attributePaths = {"campaign"})
    Optional<CampaignSend> findByUnsubscribeToken(String token);

    List<CampaignSend> findByCampaignEmailId(UUID campaignEmailId);

    @EntityGraph(attributePaths = {"contact", "contact.company"})
    List<CampaignSend> findDetailedByCampaignEmailId(UUID campaignEmailId);

    Optional<CampaignSend> findByCampaignEmailIdAndToAddress(UUID campaignEmailId, String toAddress);

    /** Locks and returns the oldest queued sends of running campaigns; other workers skip the locked rows. */
    @Query(value = """
            SELECT s.id FROM campaign_sends s
            JOIN campaigns c ON c.id = s.campaign_id
            WHERE s.status = 'QUEUED' AND c.status = 'ACTIVE'
            ORDER BY s.queued_at
            LIMIT :limit
            FOR UPDATE OF s SKIP LOCKED
            """, nativeQuery = true)
    List<UUID> lockQueued(@Param("limit") int limit);

    @Modifying
    @Query("UPDATE CampaignSend s SET s.status = 'SENDING', s.claimedAt = :now WHERE s.id IN :ids")
    int markSending(@Param("ids") Collection<UUID> ids, @Param("now") LocalDateTime now);

    /** Sends that were claimed but never finished (the instance died): never retried automatically. */
    @Modifying
    @Query("""
            UPDATE CampaignSend s SET s.status = 'FAILED', s.error = 'Interrupted while sending; not retried automatically'
            WHERE s.status = 'SENDING' AND s.claimedAt < :before
            """)
    int failStale(@Param("before") LocalDateTime before);

    @Query("SELECT COUNT(s) FROM CampaignSend s WHERE s.sender.id = :senderId AND s.status = 'SENT' AND s.sentAt >= :since")
    long countSentSince(@Param("senderId") UUID senderId, @Param("since") LocalDateTime since);

    /** Rows of [campaignEmailId, status, count]. */
    @Query("SELECT s.campaignEmail.id, s.status, COUNT(s) FROM CampaignSend s WHERE s.campaignEmail.id IN :ids GROUP BY s.campaignEmail.id, s.status")
    List<Object[]> statusCountsByEmail(@Param("ids") Collection<UUID> ids);

    /** Sent messages to this address in this conversation: the sends a reply from that address answers. */
    @Query("SELECT s FROM CampaignSend s WHERE s.gmailThreadId = :threadId AND s.toAddress = :address AND s.status = 'SENT'")
    List<CampaignSend> findSentByThreadAndAddress(@Param("threadId") String threadId, @Param("address") String address);

    /** Rows of [contactId, status, count, latest sent time] for one campaign. */
    @Query("SELECT s.contact.id, s.status, COUNT(s), MAX(s.sentAt) FROM CampaignSend s WHERE s.campaign.id = :campaignId GROUP BY s.contact.id, s.status")
    List<Object[]> statusByContact(@Param("campaignId") UUID campaignId);

    /** Rows of [campaignId, status, count]. */
    @Query("SELECT s.campaign.id, s.status, COUNT(s) FROM CampaignSend s WHERE s.campaign.id IN :ids GROUP BY s.campaign.id, s.status")
    List<Object[]> statusCountsByCampaign(@Param("ids") Collection<UUID> ids);

    /** A contact removed from the audience gets nothing more from that campaign. */
    @Modifying
    @Query("UPDATE CampaignSend s SET s.status = 'SKIPPED', s.error = 'Removed from the audience' WHERE s.campaign.id = :campaignId AND s.contact.id = :contactId AND s.status = 'QUEUED'")
    int skipQueuedForContact(@Param("campaignId") UUID campaignId, @Param("contactId") UUID contactId);

    /** An unsubscribed address gets nothing more from any campaign, including what is still queued. */
    @Modifying
    @Query("UPDATE CampaignSend s SET s.status = 'SKIPPED', s.error = 'Unsubscribed' WHERE s.toAddress = :address AND s.status = 'QUEUED'")
    int skipQueuedFor(@Param("address") String address);
}
