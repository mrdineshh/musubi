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

    /** How many contracts use a domain. */
    @Query("SELECT COUNT(DISTINCT l.contract.id) FROM ContractLineItem l WHERE l.domain.id = :domainId")
    long countContractsOfDomain(@Param("domainId") UUID domainId);
}
