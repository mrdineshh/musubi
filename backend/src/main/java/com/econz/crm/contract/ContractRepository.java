package com.econz.crm.contract;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

/**
 * The visibility rule is the JPQL form of the CRM's record access (RecordAccessService / VisibilityScopeHelper), the
 * same as for campaigns: all, owned, created, shared with the user, or shared with one of the user's teams.
 */
@Repository
public interface ContractRepository extends JpaRepository<Contract, UUID> {

    /** How many contracts use a named agreement template. */
    long countByTemplateDocId(UUID templateDocId);

    String VISIBLE = """
            (:canAll = true
             OR (:canOwned = true AND c.owner.id = :actorId)
             OR (:canCreated = true AND c.createdBy.id = :actorId)
             OR EXISTS (SELECT 1 FROM CompanyAccountTeamMember m WHERE m.companyId = c.company.id AND m.user.id = :actorId
                    AND m.role = com.econz.crm.contract.AccountTeamRole.ACCOUNT_MANAGER)
             OR (:canShared = true AND EXISTS (SELECT 1 FROM RecordUserShare s
                    WHERE s.objectType = 'CONTRACT' AND s.recordId = c.id AND s.user.id = :actorId))
             OR (:canTeam = true AND EXISTS (SELECT 1 FROM RecordTeamAccess t
                    WHERE t.objectType = 'CONTRACT' AND t.recordId = c.id AND t.team.isActive = true
                    AND t.team.id IN (SELECT tm.team.id FROM TeamMember tm WHERE tm.user.id = :actorId))))
            """;

    String FILTERS = """
            (CAST(:search AS string) IS NULL
               OR LOWER(c.title) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.contractNumber) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%'))
               OR LOWER(c.customerName) LIKE LOWER(CONCAT('%', CAST(:search AS string), '%')))
            AND (:kind IS NULL OR c.kind = :kind)
            AND (:status IS NULL OR c.status = :status)
            AND (:openOnly = false OR c.status NOT IN (com.econz.crm.contract.ContractStatus.COMPLETED,
                 com.econz.crm.contract.ContractStatus.REJECTED, com.econz.crm.contract.ContractStatus.CANCELLED))
            AND (:region IS NULL OR c.region = :region)
            AND (CAST(:companyId AS uuid) IS NULL OR c.company.id = :companyId)
            AND (CAST(:ownerId AS uuid) IS NULL OR c.owner.id = :ownerId)
            AND (:autoOnly = false OR c.autoCreated = true)
            """;

    @EntityGraph(attributePaths = {"owner", "company"})
    @Query("SELECT c FROM Contract c WHERE " + FILTERS + " AND " + VISIBLE)
    Page<Contract> search(
            @Param("search") String search,
            @Param("kind") ContractKind kind,
            @Param("status") ContractStatus status,
            @Param("region") ContractRegion region,
            @Param("companyId") UUID companyId,
            @Param("ownerId") UUID ownerId,
            @Param("openOnly") boolean openOnly,
            @Param("autoOnly") boolean autoOnly,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId,
            Pageable pageable);

    /** Number of visible contracts per status, for the board column headers and the overview. */
    @Query("SELECT c.status, COUNT(c) FROM Contract c WHERE (:kind IS NULL OR c.kind = :kind) AND " + VISIBLE
            + " GROUP BY c.status")
    List<Object[]> countByStatus(
            @Param("kind") ContractKind kind,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId);

    @EntityGraph(attributePaths = {"owner", "company"})
    List<Contract> findByCompanyIdOrderByCreatedAtDesc(UUID companyId);

    /**
     * The orders of a deal that are not cancelled, the one the deal follows first: a completed order, then the most
     * recently changed. A deal has at most one such order; older data may have more.
     */
    @Query("SELECT c FROM Contract c WHERE c.deal.id = :dealId AND c.kind = com.econz.crm.contract.ContractKind.ORDER "
            + "AND c.status <> com.econz.crm.contract.ContractStatus.CANCELLED "
            + "ORDER BY CASE WHEN c.status = com.econz.crm.contract.ContractStatus.COMPLETED THEN 0 ELSE 1 END, c.updatedAt DESC")
    List<Contract> findLiveOrdersOfDeal(@Param("dealId") UUID dealId);

    /** Completed orders with a product whose renewal deal is due to be made (renewal on or before the cutoff). */
    @Query("SELECT DISTINCT c FROM Contract c JOIN c.lineItems l WHERE c.status = com.econz.crm.contract.ContractStatus.COMPLETED "
            + "AND l.renewalEnabled = true AND l.renewalDealId IS NULL AND l.renewalDate IS NOT NULL AND l.renewalDate <= :cutoff")
    List<Contract> findCompletedWithRenewalsDue(@Param("cutoff") java.time.LocalDate cutoff);

    /** Every contract (orders and NDAs, whatever their status) whose signing authority is this contact, newest first. */
    @EntityGraph(attributePaths = {"owner", "company"})
    List<Contract> findBySignatoryContactIdOrderByCreatedAtDesc(UUID contactId);

    /** Every contract linked to a deal, newest first (a deal page lists only these, not the whole company's). */
    List<Contract> findByDealIdOrderByCreatedAtDesc(UUID dealId);

    /** The live orders of many deals at once (a deal list marks the deals that already have one). */
    @Query("SELECT c FROM Contract c WHERE c.deal.id IN :dealIds AND c.kind = com.econz.crm.contract.ContractKind.ORDER "
            + "AND c.status <> com.econz.crm.contract.ContractStatus.CANCELLED")
    List<Contract> findLiveOrdersOfDeals(@Param("dealIds") java.util.Collection<UUID> dealIds);

    default java.util.Optional<Contract> findLiveOrderOfDeal(UUID dealId) {
        return findLiveOrdersOfDeal(dealId).stream().findFirst();
    }

    long countByCompanyId(UUID companyId);

    /** Everything a person owns, for ownership transfer and for the checks before a user is deleted. */
    List<Contract> findByOwnerId(UUID ownerId);

    List<Contract> findByStatusOrderByUpdatedAtAsc(ContractStatus status);

    long countByOwnerId(UUID ownerId);

    /** Visible orders in the given statuses with their lines, for the dashboard's figures. */
    @Query("SELECT DISTINCT c FROM Contract c JOIN FETCH c.company LEFT JOIN FETCH c.domain LEFT JOIN FETCH c.lineItems "
            + "WHERE c.kind = com.econz.crm.contract.ContractKind.ORDER AND c.status IN :statuses "
            + "AND (:region IS NULL OR c.region = :region) AND " + VISIBLE)
    List<Contract> forDashboard(
            @Param("statuses") java.util.Collection<ContractStatus> statuses,
            @Param("region") ContractRegion region,
            @Param("canAll") boolean canAll,
            @Param("canOwned") boolean canOwned,
            @Param("canCreated") boolean canCreated,
            @Param("canShared") boolean canShared,
            @Param("canTeam") boolean canTeam,
            @Param("actorId") UUID actorId);
}
