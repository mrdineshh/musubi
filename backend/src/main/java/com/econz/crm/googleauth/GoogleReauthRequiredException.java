package com.econz.crm.googleauth;

/**
 * The user's Google connection can no longer produce an access token and needs the user to
 * reconnect (no refresh token, refresh token revoked/expired, or never connected).
 *
 * Permanent: callers must NOT retry; they should record the state and surface "Reconnect Google".
 */
public class GoogleReauthRequiredException extends RuntimeException {

    public GoogleReauthRequiredException(String message) {
        super(message);
    }
}
