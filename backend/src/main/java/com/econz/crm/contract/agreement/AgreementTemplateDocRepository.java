package com.econz.crm.contract.agreement;

import com.econz.crm.contract.ContractKind;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AgreementTemplateDocRepository extends JpaRepository<AgreementTemplateDoc, UUID> {

    Optional<AgreementTemplateDoc> findFirstByKindAndIsDefaultTrue(ContractKind kind);

    List<AgreementTemplateDoc> findAllByOrderByKindAscNameAsc();

    boolean existsByKindAndNameIgnoreCase(ContractKind kind, String name);
}
