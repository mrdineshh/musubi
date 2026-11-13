package com.econz.crm.contract.agreement;

import com.econz.crm.contract.ContractKind;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AgreementTemplateRepository extends JpaRepository<AgreementTemplate, UUID> {

    Optional<AgreementTemplate> findFirstByKindOrderByVersionDesc(ContractKind kind);

    List<AgreementTemplate> findByKindOrderByVersionDesc(ContractKind kind);
}
