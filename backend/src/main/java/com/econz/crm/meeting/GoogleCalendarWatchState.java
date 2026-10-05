package com.econz.crm.meeting;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * Tracks the Google Calendar events.watch() push notification channel lifecycle
 * for one CRM user.
 *
 * Watch channels expire (max 30 days from creation); the
 * {@code CalendarWatchRenewalScheduler} proactively renews channels before expiry.
 *
 * On push notification from Google:
 *   1. CalendarWebhookController validates channel_id + token against this table.
 *   2. Identifies the user from this record.
 *   3. Triggers CalendarSyncService for incremental sync.
 *
 * Mirrors the design of {@code GmailWatchState}.
 */
@Entity
@Table(name = "google_calendar_watch_state")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GoogleCalendarWatchState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    /** Google Calendar ID being watched. */
    @Column(name = "calendar_id", nullable = false, length = 255)
    @Builder.Default
    private String calendarId = "primary";

    /**
     * UUID sent to Google as the channel identifier in events.watch().
     * Returned in the X-Goog-Channel-ID header of each push notification.
     */
    @Column(name = "channel_id", nullable = false, length = 255)
    private String channelId;

    /**
     * Google's resource_id returned by events.watch().
     * Required when stopping the channel via channels.stop().
     */
    @Column(name = "resource_id", length = 255)
    private String resourceId;

    /**
     * Verification token sent to Google in events.watch() and echoed back in
     * X-Goog-Channel-Token header of each push notification.
     */
    @Column(name = "token", length = 500)
    private String token;

    /** When this channel expires (from events.watch() expiration field). */
    @Column(name = "watch_expiry", nullable = false)
    private Instant watchExpiry;

    /** False when the watch has been stopped, expired and not yet renewed. */
    @Column(name = "watch_active", nullable = false)
    @Builder.Default
    private boolean watchActive = true;

    @Enumerated(EnumType.STRING)
    @Column(name = "watch_status", nullable = false, length = 20)
    @Builder.Default
    private WatchStatus watchStatus = WatchStatus.ACTIVE;

    @Column(name = "last_notification_received_at")
    private Instant lastNotificationReceivedAt;

    @Column(name = "last_notification_processed_at")
    private Instant lastNotificationProcessedAt;

    /**
     * Determines the current real-time status of the watch channel.
     * Takes into account the stored status, watchActive flag, and expiration timestamp.
     */
    public WatchStatus determineEffectiveStatus(Instant now) {
        if (!watchActive || watchStatus == WatchStatus.STOPPED) {
            return WatchStatus.STOPPED;
        }
        if (watchStatus == WatchStatus.FAILED) {
            return WatchStatus.FAILED;
        }
        if (watchExpiry != null) {
            if (now.isAfter(watchExpiry)) {
                return WatchStatus.EXPIRED;
            }
            if (now.plus(java.time.Duration.ofHours(48)).isAfter(watchExpiry)) {
                return WatchStatus.EXPIRING;
            }
        }
        return WatchStatus.ACTIVE;
    }

    /**
     * Refreshes the stored watchStatus to reflect expiration if appropriate.
     */
    public void refreshStatus(Instant now) {
        this.watchStatus = determineEffectiveStatus(now);
        if (this.watchStatus == WatchStatus.EXPIRED || this.watchStatus == WatchStatus.STOPPED) {
            this.watchActive = false;
        }
    }

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
