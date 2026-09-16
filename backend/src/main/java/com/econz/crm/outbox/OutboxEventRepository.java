package com.econz.crm.outbox;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Repository for the transactional outbox.
 *
 * The publisher poll query uses {@code FOR UPDATE SKIP LOCKED} so that
 * multiple concurrent backend instances (Cloud Run replicas) can process
 * different batches of events simultaneously without stepping on each other.
 */
public interface OutboxEventRepository extends JpaRepository<OutboxEvent, UUID> {

    /**
     * Claim a batch of PENDING outbox events that are ready to publish.
     *
     * Uses {@code FOR UPDATE SKIP LOCKED} to guarantee that:
     *  - each event is claimed by exactly one publisher instance at a time,
     *  - slow/stuck instances do not block other instances,
     *  - no event is double-published by concurrent schedulers.
     *
     * @param now   current timestamp — only events with available_at &lt;= now are included
     * @param limit maximum number of events to claim in one batch
     */
    @Query(value = """
            SELECT *
              FROM outbox_events
             WHERE status = 'PENDING'
               AND available_at <= :now
             ORDER BY available_at ASC
             LIMIT :limit
               FOR UPDATE SKIP LOCKED
            """, nativeQuery = true)
    List<OutboxEvent> findPendingForPublishing(
            @Param("now") LocalDateTime now,
            @Param("limit") int limit);

    java.util.Optional<OutboxEvent> findByEventId(UUID eventId);

    List<OutboxEvent> findByAggregateTypeAndAggregateId(String aggregateType, UUID aggregateId);
}
