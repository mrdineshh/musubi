package com.econz.crm.contract.agreement;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AgreementTemplateRepository extends JpaRepository<AgreementTemplate, UUID> {

    Optional<AgreementTemplate> findFirstByDocIdOrderByVersionDesc(UUID docId);

    List<AgreementTemplate> findByDocIdOrderByVersionDesc(UUID docId);

    long countByDocId(UUID docId);
}
