package com.econz.crm.deal;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Repository
public interface DealRepository extends JpaRepository<Deal, UUID> {

    List<Deal> findByCompanyId(UUID companyId);

    List<Deal> findByDealOwnerId(UUID dealOwnerId);

    List<Deal> findByAssignedTeamId(UUID assignedTeamId);

    Page<Deal> findByAssignedTeamId(UUID assignedTeamId, Pageable pageable);

    @Query("""
        SELECT DISTINCT d FROM Deal d
        LEFT JOIN d.dealContacts dc
        WHERE (CAST(:search AS string) IS NULL OR LOWER(d.dealName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR d.company.id = :companyId)
        AND (CAST(:contactId AS uuid) IS NULL OR dc.contact.id = :contactId)
        AND (CAST(:pipeline AS string) IS NULL OR d.pipeline = :pipeline)
        AND (CAST(:dealStage AS string) IS NULL OR d.dealStage = :dealStage)
        AND (CAST(:dealType AS string) IS NULL OR d.dealType = :dealType)
        AND (CAST(:ownerId AS uuid) IS NULL OR d.dealOwner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR d.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR d.assignedTeam.id = :teamId)
        """)
    Page<Deal> findAllWithFilters(
        @Param("search") String search,
        @Param("companyId") UUID companyId,
        @Param("contactId") UUID contactId,
        @Param("pipeline") String pipeline,
        @Param("dealStage") String dealStage,
        @Param("dealType") String dealType,
        @Param("ownerId") UUID ownerId,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam,
        Pageable pageable
    );

    @Query("""
        SELECT DISTINCT d FROM Deal d
        LEFT JOIN d.dealContacts dc
        WHERE (CAST(:search AS string) IS NULL OR LOWER(d.dealName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
        AND (CAST(:companyId AS uuid) IS NULL OR d.company.id = :companyId)
        AND (CAST(:contactId AS uuid) IS NULL OR dc.contact.id = :contactId)
        AND (CAST(:pipeline AS string) IS NULL OR d.pipeline = :pipeline)
        AND (CAST(:dealStage AS string) IS NULL OR d.dealStage = :dealStage)
        AND (CAST(:dealType AS string) IS NULL OR d.dealType = :dealType)
        AND (CAST(:ownerId AS uuid) IS NULL OR d.dealOwner.id = :ownerId)
        AND (:filterUnassignedTeam = FALSE OR d.assignedTeam IS NULL)
        AND (CAST(:teamId AS uuid) IS NULL OR d.assignedTeam.id = :teamId)
        ORDER BY d.createdAt DESC
        """)
    List<Deal> findAllForExport(
        @Param("search") String search,
        @Param("companyId") UUID companyId,
        @Param("contactId") UUID contactId,
        @Param("pipeline") String pipeline,
        @Param("dealStage") String dealStage,
        @Param("dealType") String dealType,
        @Param("ownerId") UUID ownerId,
        @Param("teamId") UUID teamId,
        @Param("filterUnassignedTeam") boolean filterUnassignedTeam
    );

    @Query("SELECT d FROM Deal d JOIN d.dealContacts dc WHERE dc.contact.id = :contactId")
    List<Deal> findByContactId(@Param("contactId") UUID contactId);

    // ─── Phase 8 Report Queries ────────────────────────────────────────────

    @Query("""
        SELECT DISTINCT d FROM Deal d
        LEFT JOIN FETCH d.dealContacts dc
        LEFT JOIN FETCH dc.contact
        WHERE (:from IS NULL OR d.createdAt >= :from)
        AND (:to IS NULL OR d.createdAt <= :to)
        AND (CAST(:pipeline AS string) IS NULL OR d.pipeline = :pipeline)
        AND (CAST(:dealStage AS string) IS NULL OR d.dealStage = :dealStage)
        AND (CAST(:dealType AS string) IS NULL OR d.dealType = :dealType)
        AND (CAST(:ownerId AS uuid) IS NULL OR d.dealOwner.id = :ownerId)
        AND (CAST(:companyId AS uuid) IS NULL OR d.company.id = :companyId)
        """)
    Page<Deal> findForReport(
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        @Param("pipeline") String pipeline,
        @Param("dealStage") String dealStage,
        @Param("dealType") String dealType,
        @Param("ownerId") UUID ownerId,
        @Param("companyId") UUID companyId,
        Pageable pageable
    );

    @Query("""
        SELECT DISTINCT d FROM Deal d
        LEFT JOIN FETCH d.dealContacts dc
        LEFT JOIN FETCH dc.contact
        WHERE (:from IS NULL OR d.createdAt >= :from)
        AND (:to IS NULL OR d.createdAt <= :to)
        AND (CAST(:pipeline AS string) IS NULL OR d.pipeline = :pipeline)
        AND (CAST(:dealStage AS string) IS NULL OR d.dealStage = :dealStage)
        AND (CAST(:dealType AS string) IS NULL OR d.dealType = :dealType)
        AND (CAST(:ownerId AS uuid) IS NULL OR d.dealOwner.id = :ownerId)
        AND (CAST(:companyId AS uuid) IS NULL OR d.company.id = :companyId)
        ORDER BY d.createdAt DESC
        """)
    List<Deal> findAllForReport(
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        @Param("pipeline") String pipeline,
        @Param("dealStage") String dealStage,
        @Param("dealType") String dealType,
        @Param("ownerId") UUID ownerId,
        @Param("companyId") UUID companyId
    );
}
