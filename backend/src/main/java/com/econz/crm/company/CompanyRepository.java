package com.econz.crm.company;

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
public interface CompanyRepository extends JpaRepository<Company, UUID>, JpaSpecificationExecutor<Company> {

    boolean existsByDomainIgnoreCase(String domain);

    boolean existsByDomainIgnoreCaseAndIdNot(String domain, UUID id);

    Optional<Company> findByDomainIgnoreCase(String domain);

    Optional<Company> findByCompanyNameIgnoreCase(String companyName);

    List<Company> findByOwnerId(UUID ownerId);

    List<Company> findByAssignedTeamId(UUID assignedTeamId);

    Page<Company> findByAssignedTeamId(UUID assignedTeamId, Pageable pageable);

    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Company c SET c.assignedTeam = null WHERE c.assignedTeam.id = :teamId")
    void clearAssignedTeam(@Param("teamId") UUID teamId);

    @Query("""
        SELECT c FROM Company c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.companyName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.domain) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:industry AS string) IS NULL OR c.industry = :industry)
        AND (CAST(:companyType AS string) IS NULL OR c.companyType = :companyType)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        """)
    Page<Company> findAllWithFilters(
        @Param("search") String search,
        @Param("industry") String industry,
        @Param("companyType") String companyType,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam,
        Pageable pageable
    );

    /**
     * Visibility-scoped list query.
     * Enforces the user's visibility configuration flags as OR predicates:
     *   canSeeAll=true       → all records visible
     *   canSeeOwned=true     → records where owner = actorId
     *   canSeeCreated=true   → records where createdBy = actorId
     *   canSeeShared=true    → records with a record_user_shares row for actorId
     *   canSeeTeam=true      → records with a record_team_access row for a team actorId belongs to
     * Regular search/filter predicates are also applied on top.
     * Admin bypass: pass canSeeAll=true (all other flags ignored due to OR).
     */
    @Query("""
        SELECT c FROM Company c
        WHERE (
            :canSeeAll = TRUE
            OR (:canSeeOwned = TRUE AND c.owner.id = :actorId)
            OR (:canSeeCreated = TRUE AND c.createdBy.id = :actorId)
            OR (:canSeeShared = TRUE AND EXISTS (
                SELECT 1 FROM RecordUserShare rus
                WHERE rus.objectType = 'COMPANY' AND rus.recordId = c.id AND rus.user.id = :actorId
            ))
            OR (:canSeeTeam = TRUE AND EXISTS (
                SELECT 1 FROM RecordTeamAccess rta
                JOIN TeamMember tm ON tm.team.id = rta.team.id
                WHERE rta.objectType = 'COMPANY' AND rta.recordId = c.id
                  AND tm.user.id = :actorId AND rta.team.isActive = TRUE
            ))
        )
        AND (CAST(:search AS string) IS NULL OR LOWER(c.companyName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.domain) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:industry AS string) IS NULL OR c.industry = :industry)
        AND (CAST(:companyType AS string) IS NULL OR c.companyType = :companyType)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        """)
    Page<Company> findAllVisibilityScoped(
        @Param("actorId") UUID actorId,
        @Param("canSeeAll") boolean canSeeAll,
        @Param("canSeeOwned") boolean canSeeOwned,
        @Param("canSeeCreated") boolean canSeeCreated,
        @Param("canSeeShared") boolean canSeeShared,
        @Param("canSeeTeam") boolean canSeeTeam,
        @Param("search") String search,
        @Param("industry") String industry,
        @Param("companyType") String companyType,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam,
        Pageable pageable
    );

    @Query("""
        SELECT c FROM Company c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.companyName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.domain) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:industry AS string) IS NULL OR c.industry = :industry)
        AND (CAST(:companyType AS string) IS NULL OR c.companyType = :companyType)
        AND (CAST(:lifecycleStage AS string) IS NULL OR (CAST(:lifecycleStage AS string) = '__none__' AND (c.lifecycleStage IS NULL OR c.lifecycleStage = '')) OR c.lifecycleStage = :lifecycleStage)
        AND (:filterUnassigned = FALSE OR c.owner IS NULL)
        AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR c.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR c.assignedTeam.id = :teamId)
        ORDER BY c.createdAt DESC
        """)
    List<Company> findAllForExport(
        @Param("search") String search,
        @Param("industry") String industry,
        @Param("companyType") String companyType,
        @Param("lifecycleStage") String lifecycleStage,
        @Param("ownerId") UUID ownerId,
        @Param("filterUnassigned") boolean filterUnassigned,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam
    );
}
