package com.econz.crm.campaign;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface CampaignContactRepository extends JpaRepository<CampaignContact, UUID> {

    @EntityGraph(attributePaths = {"contact", "contact.company"})
    Page<CampaignContact> findByCampaignId(UUID campaignId, Pageable pageable);

    @Query("SELECT cc.contact.id FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.contact.id IN :contactIds")
    List<UUID> findExistingContactIds(@Param("campaignId") UUID campaignId, @Param("contactIds") Collection<UUID> contactIds);

    @Modifying
    @Query("DELETE FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.contact.id = :contactId")
    int deleteByCampaignIdAndContactId(@Param("campaignId") UUID campaignId, @Param("contactId") UUID contactId);

    @EntityGraph(attributePaths = {"contact", "contact.company"})
    List<CampaignContact> findAllByCampaignId(UUID campaignId);

    @EntityGraph(attributePaths = {"contact"})
    java.util.Optional<CampaignContact> findByIdAndCampaignId(UUID id, UUID campaignId);

    /** Lower-cased addresses of the uploaded people already in the campaign. */
    @Query("SELECT cc.email FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.contact IS NULL")
    List<String> findImportedEmails(@Param("campaignId") UUID campaignId);

    /** Email addresses of the CRM contacts in the campaign (as stored on the contact; compare lower-cased). */
    @Query("SELECT c.email FROM CampaignContact cc JOIN cc.contact c WHERE cc.campaign.id = :campaignId AND c.email IS NOT NULL")
    List<String> findContactEmails(@Param("campaignId") UUID campaignId);

    @EntityGraph(attributePaths = "campaign")
    List<CampaignContact> findByContactIdOrderByAddedAtDesc(UUID contactId);

    long countByCampaignId(UUID campaignId);

    @EntityGraph(attributePaths = {"campaign", "contact"})
    java.util.Optional<CampaignContact> findDetailedById(UUID id);

    /**
     * Locks one contact's row until the transaction ends. The journey engine takes it before moving a contact, so a
     * journey edit (which locks every contact of the campaign) and the engine never work on the same contact at once.
     */
    @Query(value = "SELECT cc.id FROM campaign_contacts cc WHERE cc.id = :id FOR UPDATE", nativeQuery = true)
    java.util.Optional<UUID> lockOne(@Param("id") UUID id);

    /** Locks every contact of the campaign; the engine skips locked contacts and picks them up on its next run. */
    @Query(value = "SELECT cc.id FROM campaign_contacts cc WHERE cc.campaign_id = :campaignId FOR UPDATE", nativeQuery = true)
    List<UUID> lockAllOf(@Param("campaignId") UUID campaignId);

    /** Locks and returns the contacts of running campaigns that are due; other workers skip the locked rows. */
    @Query(value = """
            SELECT cc.id FROM campaign_contacts cc
            JOIN campaigns c ON c.id = cc.campaign_id
            WHERE cc.journey_status = 'ACTIVE' AND cc.next_run_at <= :now AND c.status = 'ACTIVE'
            ORDER BY cc.next_run_at
            LIMIT :limit
            FOR UPDATE OF cc SKIP LOCKED
            """, nativeQuery = true)
    List<UUID> lockDue(@Param("now") java.time.LocalDateTime now, @Param("limit") int limit);

    /** Pushes the due time forward so that no other run picks these contacts up while they are processed. */
    @Modifying
    @Query("UPDATE CampaignContact cc SET cc.nextRunAt = :until WHERE cc.id IN :ids")
    int lease(@Param("ids") Collection<UUID> ids, @Param("until") java.time.LocalDateTime until);

    /** Starts the journey for everyone who has not started it. */
    @Modifying
    @Query("UPDATE CampaignContact cc SET cc.journeyStatus = 'ACTIVE', cc.currentStep = 0, cc.nextRunAt = :now WHERE cc.campaign.id = :campaignId AND cc.journeyStatus = 'PENDING'")
    int enroll(@Param("campaignId") UUID campaignId, @Param("now") java.time.LocalDateTime now);

    @Query("SELECT COUNT(cc) FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.journeyStatus IN ('PENDING', 'ACTIVE')")
    long countUnfinished(@Param("campaignId") UUID campaignId);

    /** Rows of [journeyStatus, count]. */
    @Query("SELECT cc.journeyStatus, COUNT(cc) FROM CampaignContact cc WHERE cc.campaign.id = :campaignId GROUP BY cc.journeyStatus")
    List<Object[]> journeyStatusCounts(@Param("campaignId") UUID campaignId);

    /** Rows of [exitReason, count] for contacts that left the journey early. */
    @Query("SELECT cc.exitReason, COUNT(cc) FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.journeyStatus = 'EXITED' GROUP BY cc.exitReason")
    List<Object[]> exitReasonCounts(@Param("campaignId") UUID campaignId);

    /**
     * One row per contact still in the journey: [the last step they reached (null: none yet), when the engine looks at
     * them next]. Not {@code currentStep}: during a wait that already names the step after it.
     */
    @Query("""
            SELECT (SELECT MAX(e.stepIndex) FROM CampaignStepEntry e WHERE e.campaignId = :campaignId AND e.memberId = cc.id), cc.nextRunAt
            FROM CampaignContact cc WHERE cc.campaign.id = :campaignId AND cc.journeyStatus = 'ACTIVE'
            """)
    List<Object[]> activePositions(@Param("campaignId") UUID campaignId);

    /** The contacts standing on one step (the last one they reached; everyone not yet looked at stands on the first). */
    @Query(value = """
            SELECT cc FROM CampaignContact cc LEFT JOIN FETCH cc.contact
            WHERE cc.campaign.id = :campaignId AND cc.journeyStatus = 'ACTIVE'
              AND COALESCE((SELECT MAX(e.stepIndex) FROM CampaignStepEntry e WHERE e.campaignId = :campaignId AND e.memberId = cc.id), 0) = :step
            ORDER BY cc.nextRunAt, cc.id
            """, countQuery = """
            SELECT COUNT(cc) FROM CampaignContact cc
            WHERE cc.campaign.id = :campaignId AND cc.journeyStatus = 'ACTIVE'
              AND COALESCE((SELECT MAX(e.stepIndex) FROM CampaignStepEntry e WHERE e.campaignId = :campaignId AND e.memberId = cc.id), 0) = :step
            """)
    org.springframework.data.domain.Page<CampaignContact> findStandingOn(@Param("campaignId") UUID campaignId, @Param("step") int step,
                                                                         org.springframework.data.domain.Pageable pageable);

    /** Rows of [campaignId, contacts that finished the journey: completed it or left early]. */
    @Query("SELECT cc.campaign.id, COUNT(cc) FROM CampaignContact cc WHERE cc.campaign.id IN :ids AND cc.journeyStatus IN ('COMPLETED', 'EXITED') GROUP BY cc.campaign.id")
    List<Object[]> finishedByCampaignIds(@Param("ids") Collection<UUID> ids);

    /** One row per campaign: [campaignId, audience size]. */
    @Query("SELECT cc.campaign.id, COUNT(cc) FROM CampaignContact cc WHERE cc.campaign.id IN :ids GROUP BY cc.campaign.id")
    List<Object[]> countByCampaignIds(@Param("ids") Collection<UUID> ids);

    @Query("SELECT COUNT(DISTINCT cc.contact.id) FROM CampaignContact cc")
    long countDistinctContacts();
}
