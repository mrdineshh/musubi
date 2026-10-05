package com.econz.crm.meeting;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * Operational tracking entity for Google Calendar sync runs.
 *
 * Records execution history, trigger source, event throughput, duration,
 * and failure details for observability and troubleshooting.
 *
 * This table is strictly operational and does NOT replace Meeting or Activity data.
 */
@Entity
@Table(name = "calendar_sync_jobs")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CalendarSyncJob {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "calendar_id", nullable = false, length = 255)
    @Builder.Default
    private String calendarId = "primary";

    @Enumerated(EnumType.STRING)
    @Column(name = "trigger_type", nullable = false, length = 30)
    @Builder.Default
    private CalendarSyncTriggerType triggerType = CalendarSyncTriggerType.MANUAL;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private CalendarSyncJobStatus status = CalendarSyncJobStatus.RUNNING;

    @Column(name = "started_at", nullable = false)
    @Builder.Default
    private Instant startedAt = Instant.now();

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "events_processed", nullable = false)
    @Builder.Default
    private int eventsProcessed = 0;

    @Column(name = "events_created", nullable = false)
    @Builder.Default
    private int eventsCreated = 0;

    @Column(name = "events_updated", nullable = false)
    @Builder.Default
    private int eventsUpdated = 0;

    @Column(name = "events_cancelled", nullable = false)
    @Builder.Default
    private int eventsCancelled = 0;

    @Column(name = "retry_count", nullable = false)
    @Builder.Default
    private int retryCount = 0;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
