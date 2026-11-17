package com.econz.crm.googleauth;

import com.econz.crm.email.GmailIntegrationState;
import com.econz.crm.email.GmailIntegrationStateRepository;
import com.econz.crm.email.GmailIntegrationStatus;
import com.econz.crm.email.UserOAuthToken;
import com.econz.crm.email.UserOAuthTokenRepository;
import com.econz.crm.googleauth.GoogleOAuthApi.TokenGrant;
import com.econz.crm.meeting.CalendarIntegrationStatus;
import com.econz.crm.meeting.GoogleCalendarIntegrationStateRepository;
import com.econz.crm.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * The single place the CRM obtains Google access tokens.
 *
 * Every Gmail / Calendar call — interactive or background — must get its token from here.
 * The service:
 *  - decrypts stored tokens,
 *  - transparently refreshes expired access tokens with the stored refresh token
 *    (under a database row lock, so several Cloud Run instances never refresh at once),
 *  - distinguishes a permanent problem (user must reconnect → {@link GoogleReauthRequiredException})
 *    from a temporary one (retry later → {@link GoogleTokenUnavailableException}),
 *  - records "needs reconnect" on the Gmail and Calendar integration states.
 *
 * Tokens are never logged.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GoogleTokenService {

    /** Refresh slightly before the real expiry so a token never dies mid-request. */
    private static final long EXPIRY_SKEW_SECONDS = 120;
    /** Lifetime assumed for access tokens handed over by a browser (legacy fallback). */
    private static final long CLIENT_TOKEN_TTL_SECONDS = 55 * 60;
    /** Browser-supplied tokens already confirmed to belong to the user (token hash -> user id + time), so Google is asked once. */
    private final java.util.concurrent.ConcurrentHashMap<String, String> verifiedClientTokens = new java.util.concurrent.ConcurrentHashMap<>();
    /** verify() trusts a connection refreshed this recently without asking Google again. */
    private static final long VERIFY_FRESH_SECONDS = 60;

    private final UserOAuthTokenRepository tokenRepository;
    private final GmailIntegrationStateRepository gmailStateRepository;
    private final GoogleCalendarIntegrationStateRepository calendarStateRepository;
    private final GoogleOAuthApi oauthApi;
    private final TokenCrypto crypto;
    private final GoogleOAuthProperties props;
    private final PlatformTransactionManager txManager;

    /** Snapshot of a user's Google connection for the UI. */
    public record ConnectionStatus(boolean connected, boolean reauthRequired, String googleEmail,
                                   String grantedScopes, List<String> missingScopes,
                                   String reason, LocalDateTime grantedAt) {}

    private record RefreshOutcome(String accessToken, String reauthReason) {}

    // ─── Reading tokens ───────────────────────────────────────────────────────

    /**
     * Returns a valid access token for the user, refreshing it if needed.
     *
     * @throws GoogleReauthRequiredException   user must reconnect Google (permanent)
     * @throws GoogleTokenUnavailableException Google temporarily unreachable (retry)
     */
    public String getAccessToken(User user) {
        UserOAuthToken t = tokenRepository.findByUserId(user.getId())
                .orElseThrow(() -> new GoogleReauthRequiredException(
                        "Google is not connected. Open your profile and click Connect Google."));

        if (!hasRefreshToken(t)) {
            // Legacy browser-supplied token: usable only until it expires; it can never be refreshed.
            if (isValid(t)) return crypto.decrypt(t.getAccessToken());
            throw new GoogleReauthRequiredException(
                    "Google session expired. Open your profile and click Connect Google to enable background sync.");
        }
        if (t.isReauthRequired()) {
            throw new GoogleReauthRequiredException(
                    t.getReauthReason() != null ? t.getReauthReason() : "Google connection needs to be renewed.");
        }
        if (isValid(t)) return crypto.decrypt(t.getAccessToken());
        return refresh(user, false);
    }

    /** Like {@link #getAccessToken} but returns empty when the user simply has no usable connection. */
    public Optional<String> findAccessToken(User user) {
        if (user == null || user.getId() == null) return Optional.empty();
        try {
            return Optional.of(getAccessToken(user));
        } catch (GoogleReauthRequiredException e) {
            return Optional.empty();
        }
    }

    /**
     * Token for a request made by the user themselves. The server-side connection always wins;
     * a browser-supplied token is only honoured for users who have not connected Google yet.
     */
    public String resolveForRequest(User user, String clientSuppliedToken) {
        if (hasServerConnection(user)) {
            return getAccessToken(user);
        }
        if (clientSuppliedToken != null && !clientSuppliedToken.isBlank() && belongsToUser(user, clientSuppliedToken)) {
            rememberClientToken(user, clientSuppliedToken);
            return clientSuppliedToken;
        }
        return getAccessToken(user);
    }

    /**
     * A browser-supplied token is only used when Google confirms it belongs to the user's own account. Without this
     * check anyone signed in to the CRM could hand over a token for any Google account and have that mailbox read, or
     * mail sent from it, as them. Confirmations are remembered briefly; if Google cannot be reached the token is
     * refused (the user is asked to connect Google), never trusted blindly.
     */
    public boolean belongsToUser(User user, String accessToken) {
        if (user == null || user.getId() == null || user.getEmail() == null || accessToken == null || accessToken.isBlank()) return false;
        String key = sha256(accessToken);
        String known = verifiedClientTokens.get(key);
        if (known != null) {
            int sep = known.indexOf('|');
            long at = Long.parseLong(known.substring(sep + 1));
            if (known.substring(0, sep).equals(user.getId().toString()) && System.currentTimeMillis() - at < CLIENT_TOKEN_TTL_SECONDS * 1000) return true;
            verifiedClientTokens.remove(key);
        }
        String owner;
        try {
            owner = oauthApi.tokenOwnerEmail(accessToken);
        } catch (GoogleTokenUnavailableException e) {
            log.warn("[GoogleTokenService] Could not verify a browser-supplied token for userId={}: {}", user.getId(), e.getMessage());
            return false;
        }
        boolean ok = owner != null && owner.trim().equalsIgnoreCase(user.getEmail().trim());
        if (ok) {
            if (verifiedClientTokens.size() > 5000) verifiedClientTokens.clear();
            verifiedClientTokens.put(key, user.getId() + "|" + System.currentTimeMillis());
        } else {
            log.warn("[GoogleTokenService] Refused a browser-supplied Google token that does not belong to userId={}", user.getId());
        }
        return ok;
    }

    private static String sha256(String s) {
        try {
            return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** True when the user completed the server-side connection and it is still usable. */
    public boolean hasServerConnection(User user) {
        if (user == null || user.getId() == null) return false;
        return tokenRepository.findByUserId(user.getId())
                .map(t -> hasRefreshToken(t) && !t.isReauthRequired())
                .orElse(false);
    }

    /**
     * Asks Google whether the saved connection still works. A refresh token can die at any moment (password change,
     * revoked access, admin policy) while the stored access token still looks valid for up to an hour, so nothing
     * would notice until a feature tried to use it. Checking proactively flags the connection as needing a reconnect
     * as soon as it is found dead, so the UI can say so before anything fails.
     *
     * A connection refreshed within the last minute is trusted as it is. A temporary Google outage never flags it.
     */
    public void verify(User user) {
        verify(user, false);
    }

    /** @param force ask Google even if the connection was refreshed a moment ago (used before starting to send). */
    public void verify(User user, boolean force) {
        if (user == null || user.getId() == null) return;
        UserOAuthToken t = tokenRepository.findByUserId(user.getId()).orElse(null);
        if (t == null || !hasRefreshToken(t) || t.isReauthRequired()) return;
        LocalDateTime last = t.getLastRefreshedAt();
        if (!force && last != null && last.isAfter(LocalDateTime.now(ZoneOffset.UTC).minusSeconds(VERIFY_FRESH_SECONDS))) return;
        try {
            refresh(user, true);
        } catch (GoogleReauthRequiredException e) {
            // Recorded on the token and on the Gmail / Calendar states by refresh(); callers see it in status().
            log.warn("[GoogleTokenService] Connection of userId={} is no longer valid: {}", user.getId(), e.getMessage());
        } catch (GoogleTokenUnavailableException e) {
            log.debug("[GoogleTokenService] Could not verify userId={} right now: {}", user.getId(), e.getMessage());
        }
    }

    public ConnectionStatus status(User user) {
        UserOAuthToken t = tokenRepository.findByUserId(user.getId()).orElse(null);
        if (t == null || !hasRefreshToken(t)) {
            return new ConnectionStatus(false, false, null, null, props.requiredScopes(), null, null);
        }
        return new ConnectionStatus(!t.isReauthRequired(), t.isReauthRequired(), t.getGoogleEmail(),
                t.getScopes(), missingScopes(t.getScopes()), t.getReauthReason(), t.getGrantedAt());
    }

    public List<String> missingScopes(String grantedScopes) {
        Set<String> granted = new HashSet<>();
        if (grantedScopes != null) granted.addAll(Arrays.asList(grantedScopes.trim().split("\\s+")));
        List<String> missing = new ArrayList<>();
        for (String s : props.requiredScopes()) {
            if (!granted.contains(s)) missing.add(s);
        }
        return missing;
    }

    // ─── Writing tokens ───────────────────────────────────────────────────────

    /** Stores the result of a successful authorization-code exchange. */
    @Transactional
    public void saveGrant(User user, TokenGrant grant) {
        UserOAuthToken t = tokenRepository.findByUserIdForUpdate(user.getId())
                .orElseGet(() -> UserOAuthToken.builder().user(user).build());

        String refresh = grant.refreshToken();
        if ((refresh == null || refresh.isBlank()) && hasRefreshToken(t)) {
            refresh = crypto.decrypt(t.getRefreshToken());
        }
        if (refresh == null || refresh.isBlank()) {
            throw new IllegalStateException("Google did not return a refresh token; the connection cannot run in the background");
        }
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        t.setAccessToken(crypto.encrypt(grant.accessToken()));
        t.setRefreshToken(crypto.encrypt(refresh));
        t.setTokenExpiry(now.plusSeconds(grant.expiresInSeconds()));
        t.setScopes(grant.scopes());
        t.setGoogleEmail(grant.email());
        t.setReauthRequired(false);
        t.setReauthReason(null);
        t.setGrantedAt(now);
        t.setLastRefreshedAt(now);
        tokenRepository.save(t);
        log.info("[GoogleTokenService] Saved Google connection for userId={}", user.getId());
    }

    /**
     * Remembers a browser-supplied access token for users who have not completed the server-side
     * connection. Never replaces a server-managed connection.
     */
    @Transactional
    public void rememberClientToken(User user, String accessToken) {
        if (user == null || accessToken == null || accessToken.isBlank()) return;
        if (!belongsToUser(user, accessToken)) return;   // never store a token from somebody else's account
        UserOAuthToken t = tokenRepository.findByUserIdForUpdate(user.getId())
                .orElseGet(() -> UserOAuthToken.builder().user(user).build());
        if (hasRefreshToken(t)) return;
        t.setAccessToken(crypto.encrypt(accessToken));
        t.setTokenExpiry(LocalDateTime.now(ZoneOffset.UTC).plusSeconds(CLIENT_TOKEN_TTL_SECONDS));
        tokenRepository.save(t);
    }

    /** Revokes the grant at Google and forgets the tokens. */
    @Transactional
    public void disconnect(User user) {
        tokenRepository.findByUserIdForUpdate(user.getId()).ifPresent(t -> {
            try {
                String toRevoke = hasRefreshToken(t) ? crypto.decrypt(t.getRefreshToken()) : crypto.decrypt(t.getAccessToken());
                oauthApi.revoke(toRevoke);
            } catch (Exception e) {
                log.warn("[GoogleTokenService] Could not revoke token for userId={}: {}", user.getId(), e.getMessage());
            }
            tokenRepository.delete(t);
        });
    }

    // ─── Refresh ──────────────────────────────────────────────────────────────

    private String refresh(User user, boolean force) {
        TransactionTemplate tx = new TransactionTemplate(txManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        RefreshOutcome outcome = tx.execute(status -> {
            UserOAuthToken t = tokenRepository.findByUserIdForUpdate(user.getId()).orElse(null);
            if (t == null) return new RefreshOutcome(null, "Google is not connected.");
            if (t.isReauthRequired()) return new RefreshOutcome(null, t.getReauthReason());
            // Another instance may have refreshed while we waited for the row lock.
            if (!force && isValid(t)) return new RefreshOutcome(crypto.decrypt(t.getAccessToken()), null);

            try {
                TokenGrant grant = oauthApi.refresh(crypto.decrypt(t.getRefreshToken()));
                LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
                t.setAccessToken(crypto.encrypt(grant.accessToken()));
                t.setTokenExpiry(now.plusSeconds(grant.expiresInSeconds()));
                if (grant.refreshToken() != null && !grant.refreshToken().isBlank()) {
                    t.setRefreshToken(crypto.encrypt(grant.refreshToken()));
                }
                if (grant.scopes() != null && !grant.scopes().isBlank()) {
                    t.setScopes(grant.scopes());
                }
                t.setLastRefreshedAt(now);
                tokenRepository.save(t);
                return new RefreshOutcome(grant.accessToken(), null);
            } catch (GoogleReauthRequiredException e) {
                t.setReauthRequired(true);
                t.setReauthReason("Google connection expired or was revoked. Reconnect Google to resume sync.");
                tokenRepository.save(t);
                return new RefreshOutcome(null, t.getReauthReason());
            }
        });

        if (outcome == null || outcome.accessToken() == null) {
            String reason = outcome != null && outcome.reauthReason() != null
                    ? outcome.reauthReason() : "Google connection needs to be renewed.";
            markIntegrationsReauthRequired(user, reason);
            throw new GoogleReauthRequiredException(reason);
        }
        return outcome.accessToken();
    }

    // ─── Integration state bookkeeping ────────────────────────────────────────

    /** Flags both Gmail and Calendar integrations so the UI can show "Reconnect Google". */
    public void markIntegrationsReauthRequired(User user, String reason) {
        TransactionTemplate tx = new TransactionTemplate(txManager);
        tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        try {
            tx.executeWithoutResult(status -> {
                GmailIntegrationState gmail = gmailStateRepository.findByUserId(user.getId()).orElse(null);
                if (gmail != null && gmail.getIntegrationStatus() != GmailIntegrationStatus.DISCONNECTED) {
                    gmail.setIntegrationStatus(GmailIntegrationStatus.REAUTH_REQUIRED);
                    gmail.setLastErrorMessage(reason);
                    gmailStateRepository.save(gmail);
                }
                calendarStateRepository.findByUserId(user.getId()).ifPresent(cal -> {
                    if (cal.getIntegrationStatus() != CalendarIntegrationStatus.DISCONNECTED) {
                        cal.setIntegrationStatus(CalendarIntegrationStatus.REAUTH_REQUIRED);
                        cal.setLastErrorMessage(reason);
                        cal.setLastSyncErrorAt(java.time.Instant.now());
                        calendarStateRepository.save(cal);
                    }
                });
            });
        } catch (Exception e) {
            log.warn("[GoogleTokenService] Could not record reauth state for userId={}: {}", user.getId(), e.getMessage());
        }
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private static boolean hasRefreshToken(UserOAuthToken t) {
        return t.getRefreshToken() != null && !t.getRefreshToken().isBlank();
    }

    private static boolean isValid(UserOAuthToken t) {
        if (t.getAccessToken() == null || t.getAccessToken().isBlank() || t.getTokenExpiry() == null) return false;
        return t.getTokenExpiry().isAfter(LocalDateTime.now(ZoneOffset.UTC).plusSeconds(EXPIRY_SKEW_SECONDS));
    }
}
