package com.econz.crm.email;

import com.econz.crm.user.User;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Stores the most recent Google OAuth tokens per CRM user.
 *
 * Used by the watch renewal and reconciliation schedulers when no
 * live frontend request is present.
 *
 * SECURITY INVARIANTS:
 *  - access_token and refresh_token must NEVER appear in logs.
 *  - Must NEVER be included in outbox payloads or CRM event envelopes.
 *  - Cloud SQL CMEK encrypts columns at rest.
 *
 * Updated on every CRM email send (frontend always provides a fresh token).
 * refresh_token is present only if the OAuth flow used access_type=offline.
 */
@Entity
@Table(name = "user_oauth_tokens")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserOAuthToken {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(nullable = false, length = 20)
    @Builder.Default
    private String provider = "GOOGLE";

    /** Current Google OAuth access token. Expires after ~1 hour. */
    @Column(name = "access_token", nullable = false, columnDefinition = "TEXT")
    private String accessToken;

    /**
     * Google OAuth refresh token. Present only when access_type=offline was
     * requested and Google issued a new one (first auth or after revocation).
     * May be null if user authenticated without offline access.
     */
    @Column(name = "refresh_token", columnDefinition = "TEXT")
    private String refreshToken;

    /** When the access token expires (from Google's expires_in response field). */
    @Column(name = "token_expiry")
    private LocalDateTime tokenExpiry;

    /** Space-separated list of granted OAuth scopes. */
    @Column(columnDefinition = "TEXT")
    private String scopes;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
