package com.econz.crm.ownership;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface RecordOwnerHistoryRepository extends JpaRepository<RecordOwnerHistory, UUID> {
    List<RecordOwnerHistory> findByObjectTypeAndRecordIdOrderByCreatedAtDesc(String objectType, UUID recordId);
}
