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
