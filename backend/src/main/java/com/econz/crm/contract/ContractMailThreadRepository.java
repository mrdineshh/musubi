package com.econz.crm.contract;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
public interface ContractMailThreadRepository extends JpaRepository<ContractMailThread, UUID> {
    boolean existsByUserIdAndGmailThreadId(UUID userId, String gmailThreadId);
}
