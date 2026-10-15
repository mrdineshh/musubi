package com.econz.crm.email;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * A mailbox change (a message added to / deleted from a user's Gmail) that could not be processed.
 *
 * The Gmail history cursor always moves forward; failed items are parked here and retried with back-off, so one bad
 * message can never block a user's whole sync, and nothing is silently dropped. After too many attempts the item is
 * marked GAVE_UP (kept for inspection and shown on the integration status).
 */
@Entity
@Table(name = "email_sync_retries")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EmailSyncRetry {

    public static final String ADDED = "ADDED";
    public static final String DELETED = "DELETED";
    public static final String PENDING = "PENDING";
    public static final String GAVE_UP = "GAVE_UP";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, length = 10)
    private String kind;

    @Column(name = "gmail_message_id", nullable = false, length = 255)
    private String gmailMessageId;

    @Column(nullable = false)
    @Builder.Default
    private int attempts = 1;

    @Column(nullable = false, length = 10)
    @Builder.Default
    private String status = PENDING;

    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "last_attempt_at")
    private LocalDateTime lastAttemptAt;

    @Column(name = "next_attempt_at", nullable = false)
    @Builder.Default
    private LocalDateTime nextAttemptAt = LocalDateTime.now();
}
