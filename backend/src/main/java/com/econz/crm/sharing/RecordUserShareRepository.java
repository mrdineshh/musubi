package com.econz.crm.sharing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RecordUserShareRepository extends JpaRepository<RecordUserShare, UUID> {

    List<RecordUserShare> findByObjectTypeAndRecordId(String objectType, UUID recordId);

    Optional<RecordUserShare> findByObjectTypeAndRecordIdAndUserId(
            String objectType, UUID recordId, UUID userId);

    boolean existsByObjectTypeAndRecordIdAndUserId(
            String objectType, UUID recordId, UUID userId);

    @Modifying
    @Transactional
    void deleteByObjectTypeAndRecordIdAndUserId(
            String objectType, UUID recordId, UUID userId);

    /** Find all shares for a given user — useful for cascading cleanup on user deactivation. */
    List<RecordUserShare> findByUserId(UUID userId);
}
