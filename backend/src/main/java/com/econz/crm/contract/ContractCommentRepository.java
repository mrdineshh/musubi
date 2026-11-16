package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ContractCommentRepository extends JpaRepository<ContractComment, UUID> {

    List<ContractComment> findByContractIdOrderByCreatedAtAsc(UUID contractId);

    List<ContractComment> findByContractIdAndAuthorSideAndPublishedFalse(UUID contractId, ContractComment.Side side);

    List<ContractComment> findByParentId(UUID parentId);

    long countByContractIdAndParentIdIsNullAndStatusAndInternalFalseAndPublishedTrue(UUID contractId, ContractComment.Status status);
}
