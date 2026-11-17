package com.econz.crm.communication;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Collections;

/**
 * Verifies that a Pub/Sub push request really comes from our Pub/Sub subscription.
 *
 * The push subscription is configured with an OIDC token (service account + audience). Cloud Run is open to
 * the public (the web app calls it directly), so the controller must check the token itself.
 *
 * Config:
 *   app.gmail.push.auth-enabled   (GMAIL_PUSH_AUTH_ENABLED, default true; set false only for local development)
 *   app.gmail.push.audience       (GMAIL_PUSH_AUDIENCE)        must equal the audience set on the subscription
 *   app.gmail.push.service-account(GMAIL_PUSH_SERVICE_ACCOUNT) email of the subscription's service account
 *
 * With authentication enabled but the audience or the service account not configured, every request is rejected
 * (fail closed).
 */
@Component
@Slf4j
public class PubSubPushVerifier {

    @Value("${app.gmail.push.auth-enabled:true}")
    private boolean authEnabled;

    @Value("${app.gmail.push.audience:}")
    private String audience;

    @Value("${app.gmail.push.service-account:}")
    private String serviceAccount;

    private volatile GoogleIdTokenVerifier verifier;

    /** @param authorizationHeader the raw {@code Authorization} header value (may be null) */
    public boolean isAuthentic(String authorizationHeader) {
        if (!authEnabled) return true;
        if (audience == null || audience.isBlank()) {
            log.error("[PubSubPushVerifier] app.gmail.push.audience is not configured - rejecting push request");
            return false;
        }
        // The audience is only a label the CALLER picks: anyone with a Google project can mint a token for it. What
        // proves the call came from our subscription is the service account, so it must be configured.
        if (serviceAccount == null || serviceAccount.isBlank()) {
            log.error("[PubSubPushVerifier] app.gmail.push.service-account is not configured - rejecting push request");
            return false;
        }
        if (authorizationHeader == null || !authorizationHeader.startsWith("Bearer ")) return false;
        try {
            GoogleIdToken token = verifier().verify(authorizationHeader.substring(7).trim());
            if (token == null) return false;
            GoogleIdToken.Payload payload = token.getPayload();
            if (!Boolean.TRUE.equals(payload.getEmailVerified())) return false;
            return serviceAccount.equalsIgnoreCase(payload.getEmail());
        } catch (Exception e) {
            log.warn("[PubSubPushVerifier] Could not verify push token: {}", e.getMessage());
            return false;
        }
    }

    private GoogleIdTokenVerifier verifier() throws Exception {
        if (verifier == null) {
            synchronized (this) {
                if (verifier == null) {
                    verifier = new GoogleIdTokenVerifier.Builder(
                            GoogleNetHttpTransport.newTrustedTransport(), GsonFactory.getDefaultInstance())
                            .setAudience(Collections.singletonList(audience))
                            .build();
                }
            }
        }
        return verifier;
    }
}
