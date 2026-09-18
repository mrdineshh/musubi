package com.econz.crm.activity;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface ActivityRepository extends JpaRepository<Activity, UUID> {

    @Query(value = """
        SELECT DISTINCT a.* FROM activities a
        INNER JOIN associations assoc 
            ON (assoc.from_object_type = 'ACTIVITY' AND assoc.from_record_id = a.id AND assoc.to_object_type = :entityType AND assoc.to_record_id = :entityId)
            OR (assoc.to_object_type = 'ACTIVITY' AND assoc.to_record_id = a.id AND assoc.from_object_type = :entityType AND assoc.from_record_id = :entityId)
        WHERE (CAST(:activityType AS VARCHAR) IS NULL OR a.activity_type = CAST(:activityType AS VARCHAR))
        ORDER BY a.activity_date DESC, a.created_at DESC
        """, nativeQuery = true)
    List<Activity> findActivitiesForEntity(
            @Param("entityType") String entityType,
            @Param("entityId") UUID entityId,
            @Param("activityType") String activityType
    );

    List<Activity> findByCreatedByIdOrderByActivityDateDescCreatedAtDesc(UUID userId);

    /** Find all activities belonging to a Gmail thread */
    List<Activity> findByGmailThreadId(String gmailThreadId);

    /** Phase 7: dedup check — used before processing any inbound Gmail message. */
    Optional<Activity> findByGmailMessageId(String gmailMessageId);
}
