package com.econz.crm.meeting;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * Tracks each CRM user's Google Calendar integration connection state.
 *
 * One row per CRM user; created when the user first connects their Google Calendar
 * account to Econz CRM. Mirrors the design of {@code GmailIntegrationState}.
 *
 * This table tracks:
 *   - The connected Calendar ID and email.
 *   - The integration health status.
 *   - The next_sync_token for incremental Calendar API sync.
 *   - Metadata about the last successful sync and any errors.
 *
 * Security: OAuth tokens are NEVER stored here. See {@code UserOAuthToken}.
 */
@Entity
@Table(name = "google_calendar_integration_state")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GoogleCalendarIntegrationState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** The CRM user whose Calendar integration is tracked here. */
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    /** Google Calendar ID connected (typically "primary"). */
    @Column(name = "calendar_id", nullable = false, length = 255)
    @Builder.Default
    private String calendarId = "primary";

    /** The Google account email that authorized Calendar access. */
    @Column(name = "calendar_email", nullable = false, length = 255)
    private String calendarEmail;

    @Enumerated(EnumType.STRING)
    @Column(name = "integration_status", nullable = false, length = 30)
    @Builder.Default
    private CalendarIntegrationStatus integrationStatus = CalendarIntegrationStatus.CONNECTED;

    /** Space-separated list of OAuth scopes confirmed at connection time. */
    @Column(name = "granted_scopes", columnDefinition = "TEXT")
    private String grantedScopes;

    /**
     * Google Calendar incremental sync token.
     * Persisted after each successful sync; used as the starting point for the next sync.
     * Set to null when a full re-sync is required (token invalidated with 410 GONE).
     */
    @Column(name = "next_sync_token", length = 1000)
    private String nextSyncToken;

    @Column(name = "last_successful_sync")
    private Instant lastSuccessfulSync;

    @Column(name = "last_sync_started_at")
    private Instant lastSyncStartedAt;

    @Column(name = "last_sync_completed_at")
    private Instant lastSyncCompletedAt;

    @Column(name = "last_sync_error_at")
    private Instant lastSyncErrorAt;

    @Column(name = "last_full_sync_at")
    private Instant lastFullSyncAt;

    /** Lease that serialises syncs of this user across all backend instances (see CalendarSyncService). */
    @Column(name = "sync_lock_until")
    private Instant syncLockUntil;

    @Column(name = "last_error_message", columnDefinition = "TEXT")
    private String lastErrorMessage;

    /**
     * Permanent business-level Calendar tracking start timestamp.
     * Established when the user first connects Calendar and preserved across all
     * re-authentications, watch renewals, token refreshes, HTTP 410 recoveries, and syncs.
     */
    @Column(name = "tracking_started_at")
    @Builder.Default
    private Instant trackingStartedAt = Instant.now();

    @Column(name = "connected_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant connectedAt = Instant.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
