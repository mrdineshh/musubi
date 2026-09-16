package com.econz.crm.outbox;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;

/**
 * JPA entity mapping the {@code outbox_events} table.
 *
 * Rows are written inside the same database transaction as the business
 * operation that produced the event. The OutboxPublisher reads PENDING rows
 * and publishes them to Google Pub/Sub asynchronously.
 *
 * Key invariant: {@code eventId} is set at creation time and never changes,
 * so downstream consumers can use it as a stable idempotency key even if
 * the same message is published more than once after a failure.
 */
@Entity
@Table(name = "outbox_events")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OutboxEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** Stable, globally-unique event identifier — unchanged across retries. */
    @Column(name = "event_id", nullable = false, unique = true)
    private UUID eventId;

    @Column(name = "event_type", nullable = false, length = 80)
    private String eventType;

    @Column(name = "aggregate_type", nullable = false, length = 50)
    private String aggregateType;

    @Column(name = "aggregate_id", nullable = false)
    private UUID aggregateId;

    /** Full CrmEventEnvelope serialised as JSONB. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "payload", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> payload;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private OutboxEventStatus status = OutboxEventStatus.PENDING;

    /** Number of publish attempts made so far. */
    @Column(name = "attempts", nullable = false)
    @Builder.Default
    private int attempts = 0;

    /**
     * Earliest time this event is eligible for the next publish attempt.
     * Set to NOW on creation; advanced by exponential backoff on failure.
     */
    @Column(name = "available_at", nullable = false)
    @Builder.Default
    private LocalDateTime availableAt = LocalDateTime.now();

    @Column(name = "published_at")
    private LocalDateTime publishedAt;

    /** Last error message from a failed publish attempt. */
    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
