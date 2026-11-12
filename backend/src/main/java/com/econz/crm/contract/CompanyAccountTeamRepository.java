package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CompanyAccountTeamRepository extends JpaRepository<CompanyAccountTeamMember, UUID> {
    List<CompanyAccountTeamMember> findByCompanyId(UUID companyId);

    @Modifying
    @Query("DELETE FROM CompanyAccountTeamMember m WHERE m.companyId = :companyId AND m.role = :role")
    void deleteByCompanyIdAndRole(@Param("companyId") UUID companyId,
                                  @Param("role") AccountTeamRole role);
}
