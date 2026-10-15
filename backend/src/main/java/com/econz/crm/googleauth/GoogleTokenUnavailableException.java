package com.econz.crm.googleauth;

/**
 * Google's token endpoint could not be reached or returned a temporary error.
 *
 * Transient: callers should let the work be retried (e.g. NACK the Pub/Sub message) and must
 * not mark the user as needing to reconnect.
 */
public class GoogleTokenUnavailableException extends RuntimeException {

    public GoogleTokenUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
