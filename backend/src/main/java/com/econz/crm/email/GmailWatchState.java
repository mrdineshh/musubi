package com.econz.crm.email;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Tracks Gmail Watch status and the history cursor for one CRM user.
 *
 * history_id is always the last SUCCESSFULLY processed Gmail historyId.
 * It is updated only after all new messages from a history batch are fully persisted.
 * This guarantees that a failed webhook returns 500, Pub/Sub retries, and the
 * next attempt re-fetches from the same safe point.
 *
 * Watch expires every 7 days; renewed proactively by GmailWatchRenewalScheduler.
 */
@Entity
@Table(name = "gmail_watch_state")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GmailWatchState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    /** The Gmail address being watched (e.g. salesperson@company.com). */
    @Column(name = "gmail_email", nullable = false, length = 255)
    private String gmailEmail;

    /** Last successfully processed historyId. String because Gmail uses int64 values. */
    @Column(name = "history_id", nullable = false, length = 30)
    private String historyId;

    /** When the current Gmail Watch expires (7 days from last watch call). */
    @Column(name = "watch_expiry", nullable = false)
    private LocalDateTime watchExpiry;

    /** False when the watch has been stopped or expired and not yet renewed. */
    @Column(name = "watch_active", nullable = false)
    @Builder.Default
    private boolean watchActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
