package com.econz.crm.googleauth;

/**
 * Thin abstraction over Google's OAuth 2.0 token endpoint so the token logic can be unit tested
 * without network access.
 */
public interface GoogleOAuthApi {

    /**
     * Result of a code exchange or refresh.
     *
     * @param refreshToken null on refresh responses (Google only re-issues it on the first consent)
     * @param email        Google account email from the id_token; only present on code exchange
     */
    record TokenGrant(String accessToken, String refreshToken, long expiresInSeconds, String scopes, String email) {}

    /** Exchanges an authorization code for tokens. */
    TokenGrant exchangeCode(String code);

    /**
     * Gets a fresh access token.
     *
     * @throws GoogleReauthRequiredException     the refresh token was revoked / expired (permanent)
     * @throws GoogleTokenUnavailableException   network or temporary Google error (retry later)
     */
    TokenGrant refresh(String refreshToken);

    /** Best-effort revocation of a token at Google. */
    void revoke(String token);

    /**
     * The email of the Google account an access token belongs to, as Google itself reports it, or null when Google says
     * the token is not valid (or does not carry the email scope). Used to refuse browser-supplied tokens that belong to
     * somebody else's account.
     *
     * @throws GoogleTokenUnavailableException Google could not be reached (the caller decides whether to trust the token)
     */
    default String tokenOwnerEmail(String accessToken) {
        return null;
    }
}
