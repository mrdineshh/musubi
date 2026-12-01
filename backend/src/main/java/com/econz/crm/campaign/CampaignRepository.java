package com.econz.crm.campaign;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * The visibility rule below is the JPQL form of the CRM's record access (RecordAccessService / VisibilityScopeHelper):
 * a user sees the campaigns their visibility settings allow: all, the ones they own, the ones they created, the ones
 * shared with them, or shared with one of their teams. Admins have every flag on.
 */
@Repository
public interface CampaignRepository extends JpaRepository<Campaign, UUID> {

    String VISIBLE = """
            (:canAll = true
             OR (:canOwned = true AND c.owner.id = :actorId)
             OR (:canCreated = true AND c.createdBy.id = :actorId)
             OR (:canShared = true AND EXISTS (SELECT 1 FROM RecordUserShare s
                    WHERE s.objectType = 'CAMPAIGN' AND s.recordId = c.id AND s.user.id = :actorId))
             OR (:canTeam = true AND EXISTS (SELECT 1 FROM RecordTeamAccess t
                    WHERE t.objectType = 'CAMPAIGN' AND t.recordId = c.id AND t.team.isActive = true
                    AND t.team.id IN (SELECT tm.team.id FROM TeamMember tm WHERE tm.user.id = :actorId))))
            """;

    @EntityGraph(attributePaths = "owner")
    @Query("SELECT c FROM Campaign c WHERE "
            + "(CAST(:search AS string) IS NULL OR LOWER(c.name) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))) "
            + "AND (:status IS NULL OR c.status = :status) "
            + "AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId) "
            + "AND " + VISIBLE)
    Page<Campaign> search(
            @Param("search") String search,
            @Param("status") CampaignStatus status,
            @Param("ownerId") UUID ownerId,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId,
            Pageable pageable);

    @Query("SELECT COUNT(c) FROM Campaign c WHERE (:status IS NULL OR c.status = :status) AND " + VISIBLE)
    long countVisible(
            @Param("status") CampaignStatus status,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId);

    @Query("SELECT COUNT(DISTINCT cc.contact.id) FROM CampaignContact cc WHERE cc.campaign.id IN "
            + "(SELECT c.id FROM Campaign c WHERE " + VISIBLE + ")")
    long countVisibleContacts(
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId);

    long countByStatus(CampaignStatus status);

    List<Campaign> findByOwnerId(UUID ownerId);

    /** The campaign, locked until the transaction ends: the schedule job may run on several instances at once. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Campaign c WHERE c.id = :id")
    java.util.Optional<Campaign> lockById(@Param("id") UUID id);

    /** Scheduled campaigns whose start date has come (the job still checks the time of day). */
    @Query("SELECT c FROM Campaign c WHERE c.status = com.econz.crm.campaign.CampaignStatus.SCHEDULED "
            + "AND c.startDate IS NOT NULL AND c.startDate <= :today")
    List<Campaign> findScheduledStartingBy(@Param("today") java.time.LocalDate today);

    /** Campaigns in this status that are meant to start on that day. */
    List<Campaign> findByStatusAndStartDate(CampaignStatus status, java.time.LocalDate startDate);

    /** Running or paused campaigns whose end date is before today. */
    @Query("SELECT c FROM Campaign c WHERE c.status IN :statuses AND c.endDate IS NOT NULL AND c.endDate < :today")
    List<Campaign> findEndedBefore(@Param("today") java.time.LocalDate today, @Param("statuses") Collection<CampaignStatus> statuses);

    /** Campaigns in one of the given statuses that the user owns or is the sender of one of the emails. */
    @Query("SELECT DISTINCT c FROM Campaign c WHERE c.status IN :statuses AND (c.owner.id = :userId "
            + "OR EXISTS (SELECT 1 FROM CampaignEmail e WHERE e.campaign = c AND e.sender.id = :userId))")
    List<Campaign> findLiveInvolving(@Param("userId") UUID userId, @Param("statuses") Collection<CampaignStatus> statuses);
}
