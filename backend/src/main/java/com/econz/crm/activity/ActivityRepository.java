package com.econz.crm.activity;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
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

    // ─── Phase 8 Report Queries ────────────────────────────────────────────

    @Query("""
        SELECT a FROM Activity a
        WHERE (:from IS NULL OR a.activityDate >= :from)
        AND (:to IS NULL OR a.activityDate <= :to)
        AND (CAST(:activityType AS string) IS NULL OR a.activityType = CAST(:activityType AS com.econz.crm.activity.ActivityType))
        AND (CAST(:ownerId AS uuid) IS NULL OR a.createdBy.id = :ownerId)
        ORDER BY a.activityDate DESC, a.createdAt DESC
        """)
    Page<Activity> findForReport(
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        @Param("activityType") String activityType,
        @Param("ownerId") UUID ownerId,
        Pageable pageable
    );

    @Query("""
        SELECT a FROM Activity a
        WHERE (:from IS NULL OR a.activityDate >= :from)
        AND (:to IS NULL OR a.activityDate <= :to)
        AND (CAST(:activityType AS string) IS NULL OR a.activityType = CAST(:activityType AS com.econz.crm.activity.ActivityType))
        AND (CAST(:ownerId AS uuid) IS NULL OR a.createdBy.id = :ownerId)
        ORDER BY a.activityDate DESC, a.createdAt DESC
        """)
    List<Activity> findAllForReport(
        @Param("from") LocalDateTime from,
        @Param("to") LocalDateTime to,
        @Param("activityType") String activityType,
        @Param("ownerId") UUID ownerId
    );
}
