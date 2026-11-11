package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

/** Small repositories of the contract module, kept together. */
public final class ContractSupportRepositories {

    private ContractSupportRepositories() {}

    @Repository
    public interface DealTypes extends JpaRepository<ContractDealType, String> {
        List<ContractDealType> findAllByOrderByPositionAsc();
    }

    @Repository
    public interface Categories extends JpaRepository<ProductCategory, UUID> {
        List<ProductCategory> findAllByOrderByPositionAscNameAsc();
        boolean existsByNameIgnoreCase(String name);
    }

    @Repository
    public interface Families extends JpaRepository<ProductFamily, UUID> {
        List<ProductFamily> findAllByOrderByPositionAscNameAsc();
        boolean existsByCategoryIdAndNameIgnoreCase(UUID categoryId, String name);
    }

    @Repository
    public interface Skus extends JpaRepository<ProductSku, UUID> {
        List<ProductSku> findAllByOrderByPositionAscNameAsc();
        boolean existsByCodeIgnoreCase(String code);
        java.util.Optional<ProductSku> findByCodeIgnoreCase(String code);
    }

    @Repository
    public interface Domains extends JpaRepository<CompanyDomain, UUID> {
        List<CompanyDomain> findByCompanyIdOrderByDomainAsc(UUID companyId);
        java.util.Optional<CompanyDomain> findByDomain(String domain);
    }

    @Repository
    public interface Events extends JpaRepository<ContractEvent, UUID> {
        List<ContractEvent> findByContractIdOrderByCreatedAtDesc(UUID contractId);
    }

    @Repository
    public interface Documents extends JpaRepository<ContractDocument, UUID> {
        List<ContractDocument> findByContractIdOrderByCreatedAtDesc(UUID contractId);

        java.util.Optional<ContractDocument> findFirstByContractIdAndStageOrderByCreatedAtDesc(UUID contractId, ContractStatus stage);
    }

    @Repository
    public interface DocumentData extends JpaRepository<ContractDocumentData, UUID> {
    }

    @Repository
    public interface Signers extends JpaRepository<ContractSigner, UUID> {
        List<ContractSigner> findByContractId(UUID contractId);

        java.util.Optional<ContractSigner> findByContractIdAndRole(UUID contractId, ContractSigner.Role role);

        java.util.Optional<ContractSigner> findByTokenHash(String tokenHash);

        /** Customers who were sent a contract and have not signed it yet. */
        @Query("SELECT s FROM ContractSigner s WHERE s.role = com.econz.crm.contract.ContractSigner.Role.CUSTOMER "
                + "AND s.status = com.econz.crm.contract.ContractSigner.Status.PENDING AND s.contractId IN "
                + "(SELECT c.id FROM Contract c WHERE c.status = com.econz.crm.contract.ContractStatus.SENT_FOR_SIGNATURE)")
        List<ContractSigner> awaitingCustomer();
    }

    @Repository
    public interface Profiles extends JpaRepository<CompanyAccountProfile, UUID> {
    }

    @Repository
    public interface AccountTeam extends JpaRepository<CompanyAccountTeamMember, UUID> {
        List<CompanyAccountTeamMember> findByCompanyId(UUID companyId);

        @Modifying
        @Query("DELETE FROM CompanyAccountTeamMember m WHERE m.companyId = :companyId AND m.role = :role")
        void deleteByCompanyIdAndRole(@org.springframework.data.repository.query.Param("companyId") UUID companyId,
                                      @org.springframework.data.repository.query.Param("role") AccountTeamRole role);
    }
}
