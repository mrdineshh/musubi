package com.econz.crm.contact;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ContactRepository extends JpaRepository<Contact, UUID>, JpaSpecificationExecutor<Contact> {

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, UUID id);

    Optional<Contact> findByEmailIgnoreCase(String email);

    /** Contacts whose email is one of the given lower-cased addresses. */
    @Query("SELECT c FROM Contact c WHERE LOWER(c.email) IN :emails")
    List<Contact> findByEmailLowerIn(@Param("emails") java.util.Collection<String> emails);

    List<Contact> findByCompanyId(UUID companyId);

    List<Contact> findByOwnerId(UUID ownerId);

    List<Contact> findByAssignedTeamId(UUID assignedTeamId);

    Page<Contact> findByAssignedTeamId(UUID assignedTeamId, Pageable pageable);

    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Contact c SET c.assignedTeam = null WHERE c.assignedTeam.id = :teamId")
    void clearAssignedTeam(@Param("teamId") UUID teamId);

    boolean existsByCompanyId(UUID companyId);

    @Query("""
        SELECT c FROM Contact c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.firstName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.lastName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(CONCAT(c.firstName, ' ', c.lastName)) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (CAST(:leadStatus AS string) IS NULL OR c.leadStatus = :leadStatus)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        """)
    Page<Contact> findAllWithFilters(
        @Param("search") String search,
        @Param("companyId") UUID companyId,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("leadStatus") String leadStatus,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam,
        Pageable pageable
    );

    /**
     * Visibility-scoped list query for contacts.
     * Applies the actor's 5 visibility flags as OR predicates.
     * Admin bypass: pass canSeeAll=true.
     */
    @Query("""
        SELECT c FROM Contact c
        WHERE (
            :canSeeAll = TRUE
            OR (:canSeeOwned = TRUE AND c.owner.id = :actorId)
            OR (:canSeeCreated = TRUE AND c.createdBy.id = :actorId)
            OR (:canSeeShared = TRUE AND EXISTS (
                SELECT 1 FROM RecordUserShare rus
                WHERE rus.objectType = 'CONTACT' AND rus.recordId = c.id AND rus.user.id = :actorId
            ))
            OR (:canSeeTeam = TRUE AND EXISTS (
                SELECT 1 FROM RecordTeamAccess rta
                JOIN TeamMember tm ON tm.team.id = rta.team.id
                WHERE rta.objectType = 'CONTACT' AND rta.recordId = c.id
                  AND tm.user.id = :actorId AND rta.team.isActive = TRUE
            ))
        )
        AND (CAST(:search AS string) IS NULL OR LOWER(c.firstName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.lastName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(CONCAT(c.firstName, ' ', c.lastName)) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (CAST(:leadStatus AS string) IS NULL OR c.leadStatus = :leadStatus)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        """)
    Page<Contact> findAllVisibilityScoped(
        @Param("actorId") UUID actorId,
        @Param("canSeeAll") boolean canSeeAll,
        @Param("canSeeOwned") boolean canSeeOwned,
        @Param("canSeeCreated") boolean canSeeCreated,
        @Param("canSeeShared") boolean canSeeShared,
        @Param("canSeeTeam") boolean canSeeTeam,
        @Param("search") String search,
        @Param("companyId") UUID companyId,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("leadStatus") String leadStatus,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam,
        Pageable pageable
    );

    @Query("""
        SELECT c FROM Contact c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.firstName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.lastName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(CONCAT(c.firstName, ' ', c.lastName)) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (CAST(:leadStatus AS string) IS NULL OR c.leadStatus = :leadStatus)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        ORDER BY c.createdAt DESC
        """)
    List<Contact> findAllForExport(
        @Param("search") String search,
        @Param("companyId") UUID companyId,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("leadStatus") String leadStatus,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam
    );
}
