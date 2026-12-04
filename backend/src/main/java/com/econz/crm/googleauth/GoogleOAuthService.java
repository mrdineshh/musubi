package com.econz.crm.googleauth;

import com.econz.crm.googleauth.GoogleOAuthApi.TokenGrant;
import com.econz.crm.user.User;
import com.econz.crm.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

/**
 * Server-side Google OAuth "authorization code" flow.
 *
 *  1. {@link #buildAuthorizationUrl} — the signed-in CRM user is sent to Google (offline access, consent prompt
 *     so Google always returns a refresh token).
 *  2. Google redirects the browser to the backend callback with a one-time code.
 *  3. {@link #handleCallback} — the code is exchanged for tokens, validated (right Google account, all scopes)
 *     and stored encrypted; the Gmail watch and Calendar sync are then started in the background.
 *
 * The OAuth "state" parameter is userId + expiry + nonce, signed with HMAC-SHA256, and works once: the nonce is
 * recorded when Google sends the browser back ({@link OAuthStateUse}).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class GoogleOAuthService {

    private static final String AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final long STATE_TTL_SECONDS = 600;

    private final GoogleOAuthProperties props;
    private final GoogleOAuthApi oauthApi;
    private final GoogleTokenService tokenService;
    private final GoogleConnectionService connectionService;
    private final UserRepository userRepository;
    private final OAuthStateUse stateUse;

    private final SecureRandom random = new SecureRandom();

    /** Outcome of the callback; {@code reason} is a short machine-readable code shown by the UI. */
    public record CallbackResult(boolean ok, String reason) {
        static CallbackResult success() { return new CallbackResult(true, "connected"); }
        static CallbackResult failure(String reason) { return new CallbackResult(false, reason); }
    }

    // ─── Step 1: authorization URL ────────────────────────────────────────────

    public String buildAuthorizationUrl(User user) {
        if (!props.isConfigured()) {
            throw new IllegalStateException("Google OAuth is not configured on the server.");
        }
        String state = signState(user.getId());
        StringBuilder sb = new StringBuilder(AUTH_URL).append('?');
        append(sb, "client_id", props.getClientId());
        append(sb, "redirect_uri", props.getRedirectUri());
        append(sb, "response_type", "code");
        append(sb, "scope", String.join(" ", props.getScopes()));
        append(sb, "access_type", "offline");          // ask Google for a refresh token
        append(sb, "prompt", "consent");               // always re-issue it (needed after reconnects)
        append(sb, "include_granted_scopes", "true");
        append(sb, "state", state);
        if (user.getEmail() != null) append(sb, "login_hint", user.getEmail());
        sb.setLength(sb.length() - 1); // trailing '&'
        return sb.toString();
    }

    // ─── Step 3: callback ─────────────────────────────────────────────────────

    public CallbackResult handleCallback(String code, String state, String error) {
        if (error != null && !error.isBlank()) {
            log.info("[GoogleOAuthService] User did not complete Google consent: {}", error);
            return CallbackResult.failure("denied");
        }
        if (code == null || code.isBlank() || state == null || state.isBlank()) {
            return CallbackResult.failure("invalid_request");
        }
        State verified = readState(state);
        if (verified == null) {
            return CallbackResult.failure("invalid_state");
        }
        // A state that has already come back once is refused, even though it is still signed and unexpired.
        if (!stateUse.claim(verified.nonce(), Instant.ofEpochSecond(verified.expiresAt()))) {
            log.warn("[GoogleOAuthService] A sign-in state was used a second time");
            return CallbackResult.failure("invalid_state");
        }
        UUID userId = verified.userId();
        User user = userRepository.findById(userId).orElse(null);
        if (user == null || !user.isActive()) {
            return CallbackResult.failure("user_not_found");
        }

        TokenGrant grant;
        try {
            grant = oauthApi.exchangeCode(code);
        } catch (GoogleTokenUnavailableException e) {
            log.warn("[GoogleOAuthService] Code exchange unavailable for userId={}: {}", userId, e.getMessage());
            return CallbackResult.failure("google_unavailable");
        } catch (IllegalArgumentException e) {
            log.warn("[GoogleOAuthService] Code exchange rejected for userId={}: {}", userId, e.getMessage());
            return CallbackResult.failure("exchange_failed");
        }

        // The connected Google account must be the user's own CRM account.
        if (grant.email() == null || user.getEmail() == null || !grant.email().equalsIgnoreCase(user.getEmail().trim())) {
            log.warn("[GoogleOAuthService] Account mismatch for userId={}", userId);
            oauthApi.revoke(grant.refreshToken() != null ? grant.refreshToken() : grant.accessToken());
            return CallbackResult.failure("account_mismatch");
        }

        // All Gmail + Calendar scopes must have been granted (Google lets users untick individual scopes).
        if (!tokenService.missingScopes(grant.scopes()).isEmpty()) {
            log.warn("[GoogleOAuthService] Missing scopes for userId={}: {}", userId, tokenService.missingScopes(grant.scopes()));
            oauthApi.revoke(grant.refreshToken() != null ? grant.refreshToken() : grant.accessToken());
            return CallbackResult.failure("scope_missing");
        }

        try {
            tokenService.saveGrant(user, grant);
        } catch (IllegalStateException e) {
            log.warn("[GoogleOAuthService] Could not save grant for userId={}: {}", userId, e.getMessage());
            return CallbackResult.failure("no_refresh_token");
        }

        connectionService.onConnectedAsync(user.getId());
        return CallbackResult.success();
    }

    // ─── State signing ────────────────────────────────────────────────────────

    String signState(UUID userId) {
        long exp = Instant.now().getEpochSecond() + STATE_TTL_SECONDS;
        byte[] nonceBytes = new byte[12];
        random.nextBytes(nonceBytes);
        String payload = userId + "." + exp + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(nonceBytes);
        String body = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return body + "." + hmac(body);
    }

    private record State(UUID userId, long expiresAt, String nonce) {}

    /** @return the user id if the state is authentic and unexpired, otherwise null */
    UUID verifyState(String state) {
        State s = readState(state);
        return s == null ? null : s.userId();
    }

    private State readState(String state) {
        try {
            int dot = state.lastIndexOf('.');
            if (dot <= 0) return null;
            String body = state.substring(0, dot);
            String sig = state.substring(dot + 1);
            if (!MessageDigest.isEqual(hmac(body).getBytes(StandardCharsets.UTF_8), sig.getBytes(StandardCharsets.UTF_8))) {
                return null;
            }
            String payload = new String(Base64.getUrlDecoder().decode(body), StandardCharsets.UTF_8);
            String[] parts = payload.split("\\.");
            if (parts.length != 3) return null;
            long exp = Long.parseLong(parts[1]);
            if (Instant.now().getEpochSecond() > exp) return null;
            return new State(UUID.fromString(parts[0]), exp, parts[2]);
        } catch (Exception e) {
            return null;
        }
    }

    private String hmac(String data) {
        try {
            String secret = props.effectiveStateSecret();
            if (secret == null || secret.isBlank()) {
                throw new IllegalStateException("No OAuth state secret configured");
            }
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException("HMAC unavailable", e);
        }
    }

    private static void append(StringBuilder sb, String k, String v) {
        sb.append(URLEncoder.encode(k, StandardCharsets.UTF_8)).append('=')
                .append(URLEncoder.encode(v, StandardCharsets.UTF_8)).append('&');
    }
}
