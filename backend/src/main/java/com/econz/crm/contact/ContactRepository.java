package com.econz.crm.contact;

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
public interface ContactRepository extends JpaRepository<Contact, UUID> {

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, UUID id);

    Optional<Contact> findByEmailIgnoreCase(String email);

    List<Contact> findByCompanyId(UUID companyId);

    List<Contact> findByOwnerId(UUID ownerId);

    List<Contact> findByAssignedTeamId(UUID assignedTeamId);

    Page<Contact> findByAssignedTeamId(UUID assignedTeamId, Pageable pageable);

    boolean existsByCompanyId(UUID companyId);

    @Query("""
        SELECT c FROM Contact c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.firstName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.lastName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
        AND (CAST(:lifecycleStage AS string) IS NULL OR c.lifecycleStage = :lifecycleStage)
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

    @Query("""
        SELECT c FROM Contact c
        WHERE (CAST(:search AS string) IS NULL OR LOWER(c.firstName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.lastName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.email) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
        AND (CAST(:lifecycleStage AS string) IS NULL OR c.lifecycleStage = :lifecycleStage)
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
