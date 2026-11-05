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
    public interface Products extends JpaRepository<ContractProduct, UUID> {
        List<ContractProduct> findAllByOrderByPositionAscNameAsc();
        boolean existsByNameIgnoreCase(String name);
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
