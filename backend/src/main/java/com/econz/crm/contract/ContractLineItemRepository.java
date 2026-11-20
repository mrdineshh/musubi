package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ContractLineItemRepository extends JpaRepository<ContractLineItem, UUID> {

    /** Lines of a domain that have a renewal Deal: closed when the domain is marked as lost. */
    @Query("SELECT l FROM ContractLineItem l WHERE l.domain.id = :domainId AND l.renewalDealId IS NOT NULL")
    List<ContractLineItem> findRenewalLinesOfDomain(@Param("domainId") UUID domainId);

    /** The renewal Deals made from a company's orders. */
    @Query("SELECT DISTINCT l.renewalDealId FROM ContractLineItem l WHERE l.contract.company.id = :companyId AND l.renewalDealId IS NOT NULL")
    List<UUID> findRenewalDealIdsOfCompany(@Param("companyId") UUID companyId);

    /** The order line a renewal Deal renews (the line that created it). */
    @Query("SELECT l FROM ContractLineItem l JOIN FETCH l.contract WHERE l.renewalDealId = :dealId")
    List<ContractLineItem> findByRenewalDealId(@Param("dealId") UUID dealId);

    /** True when the deal is the renewal deal of some earlier product line, i.e. its contract is a renewal. */
    boolean existsByRenewalDealId(UUID renewalDealId);

    /** Products of completed orders on this domain that are set to renew but have no renewal deal yet. */
    @Query("SELECT COUNT(l) FROM ContractLineItem l WHERE l.domain.id = :domainId AND l.renewalEnabled = true AND l.renewalDealId IS NULL "
            + "AND l.contract.status = com.econz.crm.contract.ContractStatus.COMPLETED")
    long countPendingRenewalsOfDomain(@Param("domainId") UUID domainId);

    /** How many contracts use a domain. */
    @Query("SELECT COUNT(DISTINCT l.contract.id) FROM ContractLineItem l WHERE l.domain.id = :domainId")
    long countContractsOfDomain(@Param("domainId") UUID domainId);
}
