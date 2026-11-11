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
public interface ContractDocumentRepository extends JpaRepository<ContractDocument, UUID> {
    List<ContractDocument> findByContractIdOrderByCreatedAtDesc(UUID contractId);

    Optional<ContractDocument> findFirstByContractIdAndStageOrderByCreatedAtDesc(UUID contractId, ContractStatus stage);
}
