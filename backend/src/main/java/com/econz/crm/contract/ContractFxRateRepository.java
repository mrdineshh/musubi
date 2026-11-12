package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ContractFxRateRepository extends JpaRepository<ContractFxRate, ContractCurrency> {
}
