package com.econz.crm.company;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CompanyRepository extends JpaRepository<Company, UUID> {

    boolean existsByDomainIgnoreCase(String domain);

    boolean existsByDomainIgnoreCaseAndIdNot(String domain, UUID id);

    Optional<Company> findByDomainIgnoreCase(String domain);

    List<Company> findByOwnerId(UUID ownerId);

    List<Company> findByAssignedTeamId(UUID assignedTeamId);

    Page<Company> findByAssignedTeamId(UUID assignedTeamId, Pageable pageable);

    @Query("""
        SELECT c FROM Company c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.companyName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.domain) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:industry AS string) IS NULL OR c.industry = :industry)
        AND (CAST(:companyType AS string) IS NULL OR c.companyType = :companyType)
        AND (CAST(:lifecycleStage AS string) IS NULL OR c.lifecycleStage = :lifecycleStage)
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

    @Query("""
        SELECT c FROM Company c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.companyName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.domain) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:industry AS string) IS NULL OR c.industry = :industry)
        AND (CAST(:companyType AS string) IS NULL OR c.companyType = :companyType)
        AND (CAST(:lifecycleStage AS string) IS NULL OR c.lifecycleStage = :lifecycleStage)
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
