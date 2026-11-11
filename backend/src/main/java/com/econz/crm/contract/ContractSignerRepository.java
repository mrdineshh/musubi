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
public interface ContractSignerRepository extends JpaRepository<ContractSigner, UUID> {
    List<ContractSigner> findByContractId(UUID contractId);

    Optional<ContractSigner> findByContractIdAndRole(UUID contractId, ContractSigner.Role role);

    Optional<ContractSigner> findByTokenHash(String tokenHash);

    /** Customers who were sent a contract and have not signed it yet. */
    @Query("SELECT s FROM ContractSigner s WHERE s.role = com.econz.crm.contract.ContractSigner.Role.CUSTOMER "
            + "AND s.status = com.econz.crm.contract.ContractSigner.Status.PENDING AND s.contractId IN "
            + "(SELECT c.id FROM Contract c WHERE c.status = com.econz.crm.contract.ContractStatus.SENT_FOR_SIGNATURE)")
    List<ContractSigner> awaitingCustomer();
}
