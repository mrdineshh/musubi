package com.econz.crm.googleauth;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Configuration for the server-side Google OAuth (authorization-code) connection.
 *
 * Secrets (client secret, state secret, token encryption key) must be supplied through
 * environment variables / Secret Manager — never committed.
 */
@Component
@ConfigurationProperties(prefix = "app.google.oauth")
@Getter
@Setter
public class GoogleOAuthProperties {

    /** OAuth web client id (Google Cloud Console → Google Auth Platform → Clients). */
    private String clientId;

    /** OAuth web client secret. */
    private String clientSecret;

    /** Redirect URI registered on the OAuth client; points at this backend's callback endpoint. */
    private String redirectUri;

    /** Base URL of the Angular app; the callback redirects the browser back here. */
    private String frontendUrl = "http://localhost:4200";

    /** HMAC secret used to sign the OAuth "state" parameter. Falls back to clientSecret when blank. */
    private String stateSecret;

    /** Base64-encoded 32-byte AES-256 key used to encrypt stored tokens. Blank = no encryption (dev only). */
    private String tokenEncryptionKey;

    /**
     * Development only: allow starting without {@link #tokenEncryptionKey} (tokens are then stored in plaintext).
     * Default false, so a deployment that lost its key refuses to start instead of silently writing plaintext tokens.
     */
    private boolean allowPlaintextTokens = false;

    /** Scopes requested from the user. Everything the CRM needs for Gmail + Calendar. */
    private List<String> scopes = List.of(
            "openid",
            "email",
            "https://www.googleapis.com/auth/gmail.readonly",
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/calendar.events",
            "https://www.googleapis.com/auth/calendar.readonly");

    /** Scopes that must be present for the connection to be considered complete. */
    public List<String> requiredScopes() {
        return List.of(
                "https://www.googleapis.com/auth/gmail.readonly",
                "https://www.googleapis.com/auth/gmail.send",
                "https://www.googleapis.com/auth/calendar.events",
                "https://www.googleapis.com/auth/calendar.readonly");
    }

    public boolean isConfigured() {
        return notBlank(clientId) && notBlank(clientSecret) && notBlank(redirectUri);
    }

    public String effectiveStateSecret() {
        return notBlank(stateSecret) ? stateSecret : clientSecret;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
