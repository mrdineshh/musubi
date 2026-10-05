package com.econz.crm.email;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Tracks each CRM user's Gmail integration connection state.
 *
 * V3 spec §6.4 — lightweight user-level integration table.
 * One row per CRM user; created when the user first connects their Gmail
 * account to Econz CRM V3.
 *
 * This is distinct from {@link GmailWatchState} (which tracks Gmail push-
 * notification watches) and from {@link UserOAuthToken} (which holds the
 * actual OAuth tokens). This table tracks the conceptual integration health
 * visible to the user and to backend routing logic.
 *
 * Security: tokens are NEVER stored here. See {@link UserOAuthToken}.
 */
@Entity
@Table(name = "gmail_integration_state")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GmailIntegrationState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /**
     * The CRM user whose Gmail integration is tracked here.
     * One-to-one; UNIQUE constraint via DB column.
     */
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    /**
     * The Gmail address the user connected (e.g. salesrep@company.com).
     * Must match the Gmail identity used by the Chrome extension.
     */
    @Column(name = "gmail_address", nullable = false, length = 255)
    private String gmailAddress;

    /**
     * Current integration health state.
     * Defaults to CONNECTED after successful OAuth consent.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "integration_status", nullable = false, length = 30)
    @Builder.Default
    private GmailIntegrationStatus integrationStatus = GmailIntegrationStatus.CONNECTED;

    /**
     * Space-separated list of OAuth scopes confirmed at the time of connection.
     * Used to detect SCOPE_INCOMPLETE states (e.g. gmail.send missing).
     */
    @Column(name = "granted_scopes", columnDefinition = "TEXT")
    private String grantedScopes;

    /**
     * Timestamp of the last successful sync or health-check.
     * Used by monitoring and reconciliation to detect stale integrations.
     */
    @Column(name = "last_successful_sync")
    private LocalDateTime lastSuccessfulSync;

    /**
     * Human-readable description of the last synchronization or
     * health-check error. Null when integrationStatus is CONNECTED.
     */
    @Column(name = "last_error_message", columnDefinition = "TEXT")
    private String lastErrorMessage;

    /** When this integration record was first created (user first connected). */
    @Column(name = "connected_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime connectedAt = LocalDateTime.now();

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
