package com.econz.crm.contract.agreement;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ContractWordingRepository extends JpaRepository<ContractWording, UUID> {

    Optional<ContractWording> findFirstByContractIdOrderByVersionDesc(UUID contractId);

    List<ContractWording> findByContractIdOrderByVersionDesc(UUID contractId);
}
