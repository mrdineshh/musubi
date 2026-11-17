package com.econz.crm.googleauth;

import com.google.api.client.auth.oauth2.TokenResponseException;
import com.google.api.client.googleapis.auth.oauth2.GoogleAuthorizationCodeTokenRequest;
import com.google.api.client.googleapis.auth.oauth2.GoogleRefreshTokenRequest;
import com.google.api.client.googleapis.auth.oauth2.GoogleTokenResponse;
import com.google.api.client.googleapis.javanet.GoogleNetHttpTransport;
import com.google.api.client.http.GenericUrl;
import com.google.api.client.http.HttpTransport;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.client.auth.oauth2.TokenResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.security.GeneralSecurityException;

/** Production {@link GoogleOAuthApi} backed by the Google API client library. */
@Component
@RequiredArgsConstructor
@Slf4j
public class GoogleOAuthApiClient implements GoogleOAuthApi {

    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String REVOKE_URL = "https://oauth2.googleapis.com/revoke";
    private static final GsonFactory JSON = GsonFactory.getDefaultInstance();

    private final GoogleOAuthProperties props;
    private volatile NetHttpTransport transport;

    private NetHttpTransport transport() {
        if (transport == null) {
            synchronized (this) {
                if (transport == null) {
                    try {
                        transport = GoogleNetHttpTransport.newTrustedTransport();
                    } catch (GeneralSecurityException | IOException e) {
                        throw new IllegalStateException("Failed to initialise HTTP transport", e);
                    }
                }
            }
        }
        return transport;
    }

    @Override
    public TokenGrant exchangeCode(String code) {
        requireConfigured();
        try {
            GoogleTokenResponse r = new GoogleAuthorizationCodeTokenRequest(
                    transport(), JSON, TOKEN_URL,
                    props.getClientId(), props.getClientSecret(), code, props.getRedirectUri())
                    .execute();
            String email = null;
            try {
                if (r.getIdToken() != null) {
                    email = r.parseIdToken().getPayload().getEmail();
                }
            } catch (Exception e) {
                log.warn("[GoogleOAuthApiClient] Could not parse id_token: {}", e.getMessage());
            }
            return new TokenGrant(r.getAccessToken(), r.getRefreshToken(),
                    r.getExpiresInSeconds() != null ? r.getExpiresInSeconds() : 3600L, r.getScope(), email);
        } catch (TokenResponseException e) {
            String err = e.getDetails() != null ? e.getDetails().getError() : null;
            throw new IllegalArgumentException("Google rejected the authorization code" + (err != null ? " (" + err + ")" : ""), e);
        } catch (IOException e) {
            throw new GoogleTokenUnavailableException("Could not reach Google to exchange the authorization code", e);
        }
    }

    @Override
    public TokenGrant refresh(String refreshToken) {
        requireConfigured();
        try {
            TokenResponse r = new GoogleRefreshTokenRequest(
                    transport(), JSON, refreshToken, props.getClientId(), props.getClientSecret())
                    .execute();
            return new TokenGrant(r.getAccessToken(), r.getRefreshToken(),
                    r.getExpiresInSeconds() != null ? r.getExpiresInSeconds() : 3600L, r.getScope(), null);
        } catch (TokenResponseException e) {
            String err = e.getDetails() != null ? e.getDetails().getError() : null;
            if ("invalid_grant".equals(err)) {
                // Revoked, expired, or the user's password / session policy invalidated the grant.
                // Google says which in error_description (e.g. "Token has been expired or revoked." or an
                // invalid_rapt reauth policy); record it, since it is the only clue to why the connection broke.
                log.warn("[GoogleOAuthApiClient] Google rejected a saved refresh token: error={} description={}",
                        err, e.getDetails().getErrorDescription());
                throw new GoogleReauthRequiredException("Google no longer accepts the saved connection (invalid_grant)");
            }
            // invalid_client / unauthorized_client / 5xx are configuration or Google-side problems,
            // not the user's fault — keep them transient so nobody is told to reconnect needlessly.
            throw new GoogleTokenUnavailableException("Google token endpoint error: " + (err != null ? err : e.getStatusCode()), e);
        } catch (IOException e) {
            throw new GoogleTokenUnavailableException("Could not reach Google to refresh the access token", e);
        }
    }

    @Override
    public void revoke(String token) {
        if (token == null || token.isBlank()) return;
        try {
            HttpTransport t = transport();
            GenericUrl url = new GenericUrl(REVOKE_URL);
            url.put("token", token);
            t.createRequestFactory().buildPostRequest(url, null).setThrowExceptionOnExecuteError(false).execute().disconnect();
        } catch (Exception e) {
            log.warn("[GoogleOAuthApiClient] Token revocation failed (non-fatal): {}", e.getMessage());
        }
    }

    @Override
    public String tokenOwnerEmail(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) return null;
        try {
            GenericUrl url = new GenericUrl("https://oauth2.googleapis.com/tokeninfo");
            url.put("access_token", accessToken);
            com.google.api.client.http.HttpResponse r = transport().createRequestFactory().buildGetRequest(url)
                    .setThrowExceptionOnExecuteError(false).execute();
            try {
                if (!r.isSuccessStatusCode()) return null;   // Google says the token is not valid
                com.google.gson.JsonObject o = com.google.gson.JsonParser.parseString(r.parseAsString()).getAsJsonObject();
                boolean verified = o.has("email_verified") && "true".equalsIgnoreCase(o.get("email_verified").getAsString());
                return (verified && o.has("email")) ? o.get("email").getAsString() : null;
            } finally {
                r.disconnect();
            }
        } catch (IOException e) {
            throw new GoogleTokenUnavailableException("Could not reach Google to check the access token", e);
        }
    }

    private void requireConfigured() {
        if (!props.isConfigured()) {
            throw new GoogleTokenUnavailableException(
                    "Google OAuth is not configured (set GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET / GOOGLE_OAUTH_REDIRECT_URI)",
                    null);
        }
    }
}
