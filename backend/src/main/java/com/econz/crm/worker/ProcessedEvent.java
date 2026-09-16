package com.econz.crm.worker;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * JPA entity mapping the {@code processed_events} table.
 *
 * One row is inserted per (eventId, consumerName) pair after successful processing.
 * The unique constraint on that pair guarantees idempotency across restarts and
 * concurrent Cloud Run instances — even if Pub/Sub delivers the same message twice.
 */
@Entity
@Table(
    name = "processed_events",
    uniqueConstraints = @UniqueConstraint(
        name = "uq_processed_event",
        columnNames = {"event_id", "consumer_name"}
    )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProcessedEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "event_id", nullable = false)
    private UUID eventId;

    /** Identifies which subscription/worker processed this event (e.g. "activity-processing-sub"). */
    @Column(name = "consumer_name", nullable = false, length = 100)
    private String consumerName;

    @Column(name = "processed_at", nullable = false)
    @Builder.Default
    private LocalDateTime processedAt = LocalDateTime.now();
}
